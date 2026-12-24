<?php

declare(strict_types=1);

use App\Modules\Sales\Application\Calendar;
use App\Modules\Sales\Application\Orders;
use App\Modules\Sales\Application\RenewPlans;
use App\Modules\Sales\Application\Subscriptions;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-01-31 10:00:00');
    $this->school = new School($this);
    foreach ([['level' => 'ACADEMY'], ['template_json' => '{"off":[]}']] as $change) {
        School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update($change);
    }
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'luis' => 'STUDENT', 'eva' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->course = function (string $title): string {
        $id = $this->school->call('POST', '/courses', ['title' => $title])->assertCreated()->json('data.id');
        $section = $this->school->call('POST', "/courses/$id/sections", ['title' => 'Unidad 1'])->json('data.sections.0.id');
        $this->school->call('POST', "/courses/$id/items", ['section_id' => $section, 'type' => 'LINK', 'title' => 'Uno', 'url' => 'https://ejemplo.test/'])->assertCreated();
        $this->school->call('POST', "/courses/$id/publish")->assertOk();

        return $id;
    };
    $this->plan = fn (array $courses, array $change = []): string => $this->school->call('POST', '/sales/plans', ['title' => 'Plan dos', 'summary' => '', 'price' => '59.90', 'included' => 2, 'listed' => true, 'courses' => $courses, ...$change])->assertOk()->json('data.0.id');
    $this->inside = fn (string $who): array => School::db()->table('enrollments')->where('student_id', $this->$who)->where('status', 'ACTIVE')->pluck('course_id')->sort()->values()->all();
    $this->sorted = fn (string ...$ids): array => collect($ids)->sort()->values()->all();
    /** Paga en la institución y queda activo. */
    $this->register = fn (string $plan, string $who = 'luis') => $this->school->call('POST', "/sales/plans/$plan/people", ['student_id' => $this->$who, 'method' => 'CASH']);
    $this->choose = fn (string $course, ?string $instead = null) => $this->school->call('POST', '/plan/courses', ['course_id' => $course, 'instead' => $instead]);
    $this->nightly = fn () => (new RenewPlans)->handle(app(TenantContext::class), app(Calendar::class), app(Subscriptions::class), app(Orders::class), app(Features::class));
    $this->pending = fn (): ?array => collect($this->school->call('GET', '/sales?status=PENDING')->assertOk()->json('data'))->first();
    $this->mine = fn (): ?array => $this->school->call('GET', '/purchases')->assertOk()->json('plan');

    $this->read = fn (string $table, string $column) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => DB::table($table)->value($column)));

    ($this->as)('admin');
    $this->a = ($this->course)('Álgebra');
    $this->b = ($this->course)('Biología');
    $this->c = ($this->course)('Cálculo');
});

it('se suscribe, paga el primer mes y elige hasta donde llega su plan', function (): void {
    $plan = ($this->plan)([$this->a, $this->b, $this->c]);
    ($this->as)('luis');
    $this->school->call('GET', '/catalog')->assertOk()->assertJsonPath('plans.0.included', 2)->assertJsonPath('plans.0.courses', ['Álgebra', 'Biología', 'Cálculo'])->assertJsonPath('subscription', null);
    $order = $this->school->call('POST', "/catalog/plans/$plan")->assertCreated()->assertJsonPath('data.total', '59.90')->assertJsonPath('data.due_on', null)->json('data.id');
    // Pedirlo dos veces no crea dos órdenes, y sin pagar no se elige nada
    expect($this->school->call('POST', "/catalog/plans/$plan")->assertCreated()->json('data.id'))->toBe($order);
    ($this->choose)($this->a)->assertJsonValidationErrorFor('plan');

    $this->school->call('POST', "/purchases/$order/payment", ['method' => 'YAPE', 'reference' => '001122'])->assertOk();
    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/confirm")->assertOk();

    ($this->as)('luis');
    expect(($this->mine)())->toMatchArray(['status' => 'ACTIVE', 'renews_on' => '2027-02-28', 'late' => false, 'may_change' => true, 'courses' => []]);
    ($this->choose)($this->a)->assertOk()->assertJsonPath('plan.courses.0.title', 'Álgebra')->assertJsonCount(2, 'plan.options');
    ($this->choose)($this->a)->assertJsonValidationErrorFor('course_id');
    ($this->choose)($this->b)->assertOk();
    ($this->choose)($this->c)->assertJsonValidationErrorFor('course_id');
    expect(($this->inside)('luis'))->toBe(($this->sorted)($this->a, $this->b));
    $this->school->call('GET', "/learn/courses/{$this->a}")->assertOk();
    $titles = array_column($this->school->call('GET', '/notices')->json('data.items'), 'title');
    expect($titles)->toContain('Tu plan «Plan dos» ya está activo');
});

it('cambia un curso por mes, y pagar por adelantado no le da otro cambio', function (): void {
    $plan = ($this->plan)([$this->a, $this->b, $this->c], ['included' => 1]);
    ($this->register)($plan)->assertCreated()->assertJsonPath('data.0.people', 1);
    ($this->as)('luis');
    ($this->choose)($this->a)->assertOk();
    ($this->choose)($this->b, $this->a)->assertOk()->assertJsonPath('plan.may_change', false);
    expect(($this->inside)('luis'))->toBe([$this->b]);
    ($this->choose)($this->c, $this->b)->assertJsonValidationErrorFor('instead');

    // Cinco días antes sale la orden; la paga ese mismo día
    $this->travelTo('2027-02-24 10:00:00');
    ($this->nightly)();
    ($this->as)('admin');
    $this->school->call('POST', '/sales/'.($this->pending)()['id'].'/confirm', ['method' => 'CASH'])->assertOk();
    ($this->as)('luis');
    expect(($this->mine)())->toMatchArray(['renews_on' => '2027-03-31', 'may_change' => false]);
    $this->travelTo('2027-03-01 10:00:00');
    ($this->choose)($this->a, $this->b)->assertOk()->assertJsonPath('plan.courses.0.title', 'Álgebra');
});

it('cada mes sale una sola orden, se avisa, y si no paga el plan termina a los tres días', function (): void {
    $plan = ($this->plan)([$this->a, $this->b]);
    ($this->register)($plan)->assertCreated();
    ($this->as)('luis');
    ($this->choose)($this->a)->assertOk();
    $this->travelTo('2027-02-22 10:00:00');
    ($this->nightly)();
    ($this->as)('admin');
    expect(($this->pending)())->toBeNull();

    $this->travelTo('2027-02-23 10:00:00');
    ($this->nightly)();
    ($this->nightly)();
    $this->school->call('GET', '/sales?status=PENDING')->assertJsonCount(1, 'data')->assertJsonPath('data.0.due_on', '2027-02-28')->assertJsonPath('data.0.items.0.title', 'Plan dos');
    $this->travelTo('2027-03-03 10:00:00');
    ($this->nightly)();
    expect(($this->inside)('luis'))->toBe([$this->a]);
    $this->school->call('GET', '/sales/subscriptions')->assertJsonPath('data.0.late', true)->assertJsonPath('data.0.courses', ['Álgebra']);

    $this->travelTo('2027-03-04 10:00:00');
    ($this->nightly)();
    expect(($this->inside)('luis'))->toBe([])->and(($this->pending)())->toBeNull();
    $this->school->call('GET', '/sales/subscriptions?status=ENDED')->assertJsonCount(1, 'data');
    ($this->as)('luis');
    $titles = array_column($this->school->call('GET', '/notices')->json('data.items'), 'title');
    expect($titles)->toContain('Pronto vence el pago de este mes de «Plan dos»', 'Venció el pago de este mes de «Plan dos»', 'Terminó tu plan «Plan dos»')->and(($this->mine)())->toBeNull();
    // Puede tomar uno otra vez
    $this->school->call('POST', "/catalog/plans/$plan")->assertCreated();
});

it('un pago avisado o en camino no deja que el plan termine', function (): void {
    $plan = ($this->plan)([$this->a, $this->b]);
    ($this->register)($plan)->assertCreated();
    $this->travelTo('2027-02-25 10:00:00');
    ($this->nightly)();
    ($this->as)('luis');
    ($this->choose)($this->a)->assertOk();
    $order = $this->school->call('GET', '/purchases')->json('data.0.id');
    $this->school->call('POST', "/purchases/$order/payment", ['method' => 'PLIN', 'reference' => '77'])->assertOk();
    $this->school->call('POST', '/plan/cancel')->assertJsonValidationErrorFor('plan');
    $this->travelTo('2027-03-20 10:00:00');
    ($this->nightly)();
    expect(($this->inside)('luis'))->toBe([$this->a]);
    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/confirm")->assertOk();
    // El día de pago no se corre por pagar tarde
    $this->school->call('GET', '/sales/subscriptions')->assertJsonPath('data.0.renews_on', '2027-03-31')->assertJsonPath('data.0.late', false);
});

it('al cancelar sigue hasta el fin del mes pagado, y puede arrepentirse', function (): void {
    $plan = ($this->plan)([$this->a, $this->b]);
    ($this->register)($plan)->assertCreated();
    ($this->as)('luis');
    ($this->choose)($this->a)->assertOk();
    $this->travelTo('2027-02-25 10:00:00');
    ($this->nightly)();
    $this->school->call('POST', '/plan/cancel')->assertOk()->assertJsonPath('plan.cancelling', true)->assertJsonPath('data.0.status', 'CANCELLED');
    ($this->nightly)();
    expect(($this->inside)('luis'))->toBe([$this->a]);
    $this->school->call('POST', '/plan/resume')->assertOk()->assertJsonPath('plan.cancelling', false);
    ($this->nightly)();
    expect($this->school->call('GET', '/purchases')->json('data.0.status'))->toBe('PENDING');
    $this->school->call('POST', '/plan/cancel')->assertOk();
    $this->travelTo('2027-02-28 10:00:00');
    ($this->nightly)();
    expect(($this->inside)('luis'))->toBe([])->and(($this->mine)())->toBeNull();
    $this->school->call('POST', '/plan/resume')->assertNotFound();
});

it('anular el mes que corre termina el plan; anular uno adelantado, no', function (): void {
    $plan = ($this->plan)([$this->a, $this->b]);
    ($this->register)($plan)->assertCreated();
    ($this->as)('luis');
    ($this->choose)($this->a)->assertOk();
    $this->travelTo('2027-02-24 10:00:00');
    ($this->nightly)();
    ($this->as)('admin');
    $second = ($this->pending)()['id'];
    $this->school->call('POST', "/sales/$second/confirm", ['method' => 'CASH'])->assertOk();
    $this->school->call('POST', "/sales/$second/annul", ['reason' => 'Pagó dos veces.'])->assertOk();
    $this->school->call('GET', '/sales/subscriptions')->assertJsonPath('data.0.renews_on', '2027-02-28')->assertJsonPath('data.0.cancelling', true);
    expect(($this->inside)('luis'))->toBe([$this->a]);

    $first = $this->school->call('GET', '/sales?status=PAID')->json('data.0.id');
    $this->school->call('POST', "/sales/$first/annul", ['reason' => 'Se devolvió.'])->assertOk();
    expect(($this->inside)('luis'))->toBe([]);
    $this->school->call('GET', '/sales/subscriptions')->assertJsonCount(0, 'data');
});

it('lo que compró por su cuenta no lo pierde con el plan', function (): void {
    $plan = ($this->plan)([$this->a, $this->b]);
    $this->school->call('PUT', "/sales/offers/{$this->a}", ['price' => '100', 'listed' => true])->assertOk();
    $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $this->a, 'bundle' => false, 'amount' => '100', 'parts' => 1, 'method' => 'CASH'])->assertCreated();
    ($this->register)($plan)->assertCreated();
    ($this->as)('luis');
    // Ya lo tiene: no gasta un cupo en él
    ($this->choose)($this->a)->assertJsonValidationErrorFor('course_id');
    ($this->choose)($this->b)->assertOk();
    ($this->as)('admin');
    $order = collect($this->school->call('GET', '/sales?status=PAID')->json('data'))->firstWhere('subscription_id', '!==', null)['id'];
    $this->school->call('POST', "/sales/$order/annul", ['reason' => 'Se devolvió.'])->assertOk();
    expect(($this->inside)('luis'))->toBe([$this->a]);
});

it('un solo plan a la vez; cambiar el que no pagó cierra la orden anterior', function (): void {
    $one = ($this->plan)([$this->a, $this->b]);
    $two = $this->school->call('POST', '/sales/plans', ['title' => 'Todo', 'price' => '90', 'included' => null, 'listed' => true, 'courses' => [$this->a, $this->b, $this->c]])->assertOk()->json('data.1.id');
    ($this->as)('luis');
    $this->school->call('POST', "/catalog/plans/$one")->assertCreated();
    $this->school->call('POST', "/catalog/plans/$two")->assertCreated();
    expect(array_column($this->school->call('GET', '/purchases')->json('data'), 'status'))->toBe(['PENDING', 'CANCELLED']);
    ($this->as)('admin');
    $this->school->call('POST', '/sales/'.($this->pending)()['id'].'/confirm', ['method' => 'CASH'])->assertOk();
    ($this->register)($one)->assertJsonValidationErrorFor('plan');
    ($this->as)('luis');
    $this->school->call('POST', "/catalog/plans/$one")->assertJsonValidationErrorFor('plan');
    foreach ([$this->a, $this->b, $this->c] as $course) {
        ($this->choose)($course)->assertOk();
    }
    expect(($this->inside)('luis'))->toHaveCount(3);
});

it('subir el precio no cambia el de quien ya está suscrito', function (): void {
    $plan = ($this->plan)([$this->a, $this->b]);
    ($this->register)($plan)->assertCreated();
    $this->school->call('PUT', "/sales/plans/$plan", ['title' => 'Plan dos', 'price' => '80', 'included' => 1, 'listed' => false, 'courses' => [$this->a]])->assertOk();
    $this->travelTo('2027-02-25 10:00:00');
    ($this->nightly)();
    expect(($this->pending)()['total'])->toBe('59.90');
    ($this->as)('eva');
    $this->school->call('GET', '/catalog')->assertJsonPath('plans', []);
    $this->school->call('POST', "/catalog/plans/$plan")->assertNotFound();
});

it('pide lo que falta y no deja incluir más cursos que los marcados', function (): void {
    $this->school->call('POST', '/sales/plans', [])->assertJsonValidationErrors(['title', 'price', 'listed', 'courses']);
    $this->school->call('POST', '/sales/plans', ['title' => 'X', 'price' => '10', 'included' => 3, 'listed' => true, 'courses' => [$this->a]])->assertJsonValidationErrorFor('included');
    $draft = $this->school->call('POST', '/courses', ['title' => 'Borrador'])->json('data.id');
    $this->school->call('POST', '/sales/plans', ['title' => 'X', 'price' => '10', 'included' => 1, 'listed' => true, 'courses' => [$draft]])->assertJsonValidationErrorFor('courses');
});

it('donde nada se corta por una deuda no hay planes', function (): void {
    $plan = ($this->plan)([$this->a, $this->b]);
    foreach ([['level' => 'SCHOOL'], ['template_json' => '{"off":[]}']] as $change) {
        School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update($change);
    }
    $this->school->call('GET', '/sales/plans')->assertOk()->assertJsonPath('offered', false);
    ($this->register)($plan)->assertNotFound();
    ($this->as)('luis');
    $this->school->call('GET', '/catalog')->assertJsonPath('plans', []);
    $this->school->call('POST', "/catalog/plans/$plan")->assertNotFound();
});

it('solo quien ve las ventas maneja los planes, y cada quien toca solo el suyo', function (): void {
    $plan = ($this->plan)([$this->a, $this->b]);
    ($this->register)($plan)->assertCreated();
    $id = $this->school->call('GET', '/sales/subscriptions?q=luis')->json('data.0.id') ?? $this->school->call('GET', '/sales/subscriptions')->json('data.0.id');
    foreach (['docente', 'eva'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/sales/plans')->assertForbidden();
        $this->school->call('POST', "/sales/subscriptions/$id/cancel")->assertForbidden();
        $this->school->call('POST', '/plan/cancel')->assertStatus($who === 'eva' ? 404 : 403);
    }
    ($this->as)('admin');
    $this->school->call('POST', "/sales/subscriptions/$id/cancel")->assertNoContent();
    $this->school->call('POST', "/sales/subscriptions/$id/resume")->assertNoContent();
    expect(json_encode($this->school->call('GET', '/audit')->json(), JSON_UNESCAPED_UNICODE))->toContain('Plan dos');
});

it('la base no deja dos planes vivos ni deber dos veces el mismo mes', function (): void {
    $plan = ($this->plan)([$this->a, $this->b]);
    ($this->register)($plan)->assertCreated();
    // Con el permiso de la aplicación, que es quien escribe
    $write = fn (string $table, array $row) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => DB::transaction(fn () => DB::table($table)->insert(['id' => (string) Str::uuid(), 'tenant_id' => $this->school->tenant, 'student_id' => $this->luis, ...$row]))));
    $id = ($this->read)('sales_subscriptions', 'id');
    expect(fn () => $write('sales_subscriptions', ['plan_id' => $plan, 'title' => 'Otro', 'price' => '5']))->toThrow(QueryException::class, 'sales_subscriptions_one_live');
    $month = ['total' => '5', 'created_by' => $this->luis, 'subscription_id' => $id, 'due_on' => '2027-02-28'];
    $write('sales_orders', [...$month, 'number' => 90]);
    expect(fn () => $write('sales_orders', [...$month, 'number' => 91]))->toThrow(QueryException::class, 'sales_orders_one_open_month');
});

it('la página pública muestra los planes y anota a quien le interesa uno', function (): void {
    $plan = ($this->plan)([$this->a, $this->b]);
    $this->school->call('PUT', '/sales/web', ['open' => true, 'intro' => '', 'whatsapp' => ''])->assertOk();
    $this->school->call('DELETE', '/session');
    $page = $this->school->call('GET', '/web')->assertOk()->assertJsonPath('data.plans.0.title', 'Plan dos')->json('data.plans.0');
    expect(array_keys($page))->toBe(['id', 'title', 'summary', 'price', 'included', 'courses']);
    $this->school->call('POST', '/web/leads', ['name' => 'Rosa', 'email' => 'rosa@ejemplo.test', 'phone' => '', 'message' => '', 'product_id' => $plan, 'bundle' => false, 'consent' => true])->assertNoContent();
    expect(($this->read)('sales_leads', 'interest'))->toBe('Plan dos');
});
