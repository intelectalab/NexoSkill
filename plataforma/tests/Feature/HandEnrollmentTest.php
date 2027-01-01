<?php

declare(strict_types=1);

use App\Modules\Courses\Application\AdvanceWaitlists;
use App\Modules\Sales\Application\Orders;
use App\Modules\Sales\Application\RemindInstallments;
use App\Modules\Sales\Domain\ModulePlan;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-01-04 15:00:00');
    $this->school = new School($this);
    foreach ([['level' => 'HIGHER'], ['template_json' => '{"off":[]}']] as $change) {
        School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update($change);
    }
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'luis' => 'STUDENT', 'eva' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->price = fn (string $course, array $change = []) => $this->school->call('PUT', "/sales/offers/$course/modules", ['initial' => '100', 'amounts' => ['150', '150', '150'], 'first_part' => 'NEXT_MONTH', 'first_part_on' => null, 'due_day' => null, 'full_discount' => 0,
        'sells_to' => 'ALL', 'in_order' => false, 'opens_unpaid' => false, 'paid_certificate' => false, 'initial_opens_first' => true, 'opens' => null, 'listed' => true, 'featured' => false, ...$change]);
    /** Bienvenida y cuatro módulos: el pago inicial abre los dos primeros y cada cuota, uno más. */
    $this->course = function (array $change = [], bool $sells = true): string {
        $draft = $this->school->call('POST', '/courses', ['title' => 'Verano'])->assertCreated()->json('data');
        foreach (['Bienvenida', 'Módulo 1', 'Módulo 2', 'Módulo 3', 'Módulo 4'] as $title) {
            $sections = $this->school->call('POST', "/courses/{$draft['id']}/sections", ['title' => $title])->json('data.sections');
            $this->school->call('POST', "/courses/{$draft['id']}/items", ['section_id' => end($sections)['id'], 'type' => 'LINK', 'title' => "Lectura de $title", 'url' => 'https://ejemplo.test/'])->assertCreated();
        }
        School::asSystem(fn ($db) => $db->table('course_sections')->where('tenant_id', $this->school->tenant)->where('id', $draft['sections'][0]['id'])->delete());
        $sells && ($this->price)($draft['id'], $change)->assertOk();
        $this->school->call('POST', "/courses/{$draft['id']}/publish")->assertOk();

        return $draft['id'];
    };
    $this->enroll = fn (string $course, array $more = [], string $who = 'luis') => $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->$who], ...$more]);
    // Las ventas no las ve ni el equipo de NexoSkill: se leen como la institución
    $this->orders = fn (string $who = 'luis'): array => app(TenantContext::class)->runForTenant($this->school->tenant, fn (): array => app(TenantContext::class)->elevate(fn (): array => DB::table('sales_orders')->where('student_id', $this->$who)->orderBy('number')->get()->all()));
    $this->pay = fn (int $n, string $who = 'luis') => $this->school->call('POST', '/sales/receivables/'.($this->orders)($who)[$n]->id.'/pay', ['method' => 'CASH']);
    /** El curso como lo ve quien estudia. */
    $this->learn = function (string $course, string $who = 'luis'): array {
        ($this->as)($who);
        $shown = $this->school->call('GET', "/learn/courses/$course")->assertOk()->json('data');
        ($this->as)('admin');

        return $shown;
    };
    $this->open = fn (string $course, string $who = 'luis'): array => array_values(array_column(array_filter(($this->learn)($course, $who)['sections'], fn (array $s): bool => ! in_array($s['module']['reason'] ?? 'OPEN', ['MODULE', 'PREVIOUS'], true)), 'title'));
    $this->said = fn (string $action): array => School::db()->table('audit_events')->where('tenant_id', $this->school->tenant)->where('action', $action)->pluck('actor_user_id')->all();
    ($this->as)('admin');
});

it('las cuotas vencen cada cierto número de días, semanas o meses', function (int $every, string $unit, array $days): void {
    $plan = new ModulePlan(array_fill(0, 5, 1000), [], 'NEXT_MONTH', every: $every, unit: $unit);
    expect($plan->dates('2027-01-31'))->toBe(['2027-01-31', ...$days]);
})->with([
    'cada semana' => [1, 'WEEK', ['2027-02-07', '2027-02-14', '2027-02-21', '2027-02-28']],
    'cada dos semanas' => [2, 'WEEK', ['2027-02-14', '2027-02-28', '2027-03-14', '2027-03-28']],
    'cada 4 días' => [4, 'DAY', ['2027-02-04', '2027-02-08', '2027-02-12', '2027-02-16']],
    'cada mes, como siempre' => [1, 'MONTH', ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']],
]);

it('un ciclo de verano se paga dentro del ciclo, y cada pago abre su módulo', function (): void {
    // El día fijo del mes no significa nada por semanas: no se guarda
    $course = ($this->course)(['every' => 1, 'every_unit' => 'WEEK', 'due_day' => 5]);
    $terms = $this->school->call('GET', "/sales/offers/$course")->assertOk()->json('data.modules');
    expect($terms)->toMatchArray(['every' => 1, 'every_unit' => 'WEEK', 'due_day' => null, 'may_advance' => true])->and(array_column($terms['calendar'], 'due_on'))->toBe(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
    ($this->as)('luis');
    $this->school->call('POST', "/catalog/$course", ['parts' => 4])->assertCreated();
    ($this->as)('admin');
    expect(array_column(($this->orders)(), 'due_on'))->toBe(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
    $this->school->call('POST', '/sales/'.($this->orders)()[0]->id.'/confirm', ['method' => 'CASH', 'parts' => 3])->assertOk();
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1', 'Módulo 2', 'Módulo 3']);

    ($this->price)($course, ['every' => 0])->assertJsonValidationErrorFor('every');
    ($this->price)($course, ['every_unit' => 'YEAR'])->assertJsonValidationErrorFor('every_unit');
    // Copiar el curso copia cómo se cobra
    $copy = $this->school->call('POST', "/courses/$course/copy", ['title' => 'Otro verano'])->assertCreated()->json('data.id');
    expect($this->school->call('GET', "/sales/offers/$copy")->assertOk()->json('data.modules'))->toMatchArray(['every' => 1, 'every_unit' => 'WEEK', 'may_advance' => true]);
});

it('matriculado a mano debe sus cuotas, y en efectivo se abren una por una', function (): void {
    $course = ($this->course)();
    // Sin decir nada se cobra por módulos
    ($this->enroll)($course)->assertOk()->assertJsonPath('data.added', 1);
    $orders = ($this->orders)();
    expect(array_column($orders, 'status'))->toBe(['PENDING', 'PENDING', 'PENDING', 'PENDING'])->and(array_column($orders, 'total'))->toBe(['100.00', '150.00', '150.00', '150.00'])
        ->and(array_column($orders, 'due_on'))->toBe(['2027-01-04', '2027-02-04', '2027-03-04', '2027-04-04'])->and(($this->open)($course))->toBe([])->and(($this->said)('sale.by_modules'))->toBe([$this->admin]);
    // Se cobra desde hoy, y está donde se cobran las cuotas
    $this->school->call('GET', '/sales/receivables?show=DUE')->assertOk()->assertJsonCount(4, 'data');
    // Matricularlo otra vez no lo duplica
    ($this->enroll)($course)->assertJsonPath('data.added', 0);
    expect(($this->orders)())->toHaveCount(4);

    ($this->pay)(0)->assertNoContent();
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1']);
    $lock = ($this->learn)($course)['sections'][2]['module'];
    expect($lock)->toMatchArray(['reason' => 'MODULE', 'at' => '2027-02-04', 'company' => false, 'part' => 1, 'paid' => false, 'amount' => '150.00', 'order' => $orders[1]->id, 'needs' => null]);

    // Con todo lo abierto terminado, el avance no llega a 100
    ($this->as)('luis');
    foreach (array_slice($this->school->call('GET', "/learn/courses/$course")->json('data.sections'), 0, 2) as $section) {
        $this->school->call('GET', "/learn/courses/$course/items/{$section['items'][0]['id']}")->assertOk();
    }
    expect($this->school->call('GET', "/learn/courses/$course")->json('data.progress'))->toBe(40);
    // Avisa que pagó: no abre nada hasta que lo confirmen. En efectivo o con tarjeta no se puede avisar
    $second = ($this->orders)()[1]->id;
    foreach (['CASH', 'CARD'] as $method) {
        $this->school->call('POST', "/purchases/$second/payment", ['method' => $method, 'reference' => 'X-1'])->assertJsonValidationErrorFor('method');
    }
    $this->school->call('POST', "/purchases/$second/payment", ['method' => 'YAPE', 'reference' => 'OP-9'])->assertOk();
    expect(($this->orders)()[1]->status)->toBe('REVIEW')->and(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1']);
    $this->school->call('POST', "/sales/$second/confirm", ['method' => 'CASH'])->assertOk();
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1', 'Módulo 2'])->and(($this->orders)()[1]->method)->toBe('CASH');
    ($this->pay)(2)->assertNoContent();
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1', 'Módulo 2', 'Módulo 3']);
});

it('quien fue matriculado a mano no se quita la deuda solo', function (): void {
    $course = ($this->course)();
    ($this->enroll)($course)->assertOk();
    ($this->as)('luis');
    $first = ($this->orders)()[0]->id;
    $this->school->call('POST', "/purchases/$first/cancel")->assertJsonValidationErrorFor('order');
    $this->school->call('POST', "/catalog/$course", ['parts' => 1])->assertUnprocessable();
    ($this->as)('admin');
    expect(($this->open)($course))->toBe([]);
    // Si entra otro día, pedirlo por su cuenta tampoco cambia lo que debe
    ($this->enroll)($course, ['starts_on' => '2027-02-01'], 'eva')->assertOk();
    ($this->as)('eva');
    $this->school->call('POST', "/catalog/$course", ['parts' => 1]);
    expect(array_column(($this->orders)('eva'), 'status'))->toBe(['PENDING', 'PENDING', 'PENDING', 'PENDING']);
});

it('se le recuerda como a cualquiera, y al darlo de baja sin haber pagado ya no debe', function (): void {
    $course = ($this->course)();
    ($this->enroll)($course)->assertOk();
    app()->call([new RemindInstallments, 'handle']);
    expect(School::db()->table('notifications')->where('user_id', $this->luis)->where('template_code', 'SALE')->count())->toBe(1);
    $this->school->call('DELETE', "/courses/$course/participants/$this->luis")->assertNoContent();
    expect(array_unique(array_column(($this->orders)(), 'status')))->toBe(['CANCELLED']);
    // Vuelve: debe otra vez, y las anteriores no le abren nada
    ($this->enroll)($course)->assertOk();
    expect(($this->open)($course))->toBe([]);
    // Anular la compra también lo saca
    $this->school->call('POST', '/sales/'.($this->orders)()[4]->id.'/annul', ['reason' => 'Se retira.'])->assertOk();
    ($this->as)('luis');
    $this->school->call('GET', "/learn/courses/$course")->assertNotFound();
});

it('pagado completo o exonerado entra a todo, y queda anotado quién lo decidió', function (): void {
    $course = ($this->course)(['full_discount' => 10]);
    ($this->enroll)($course, ['charge' => 'PAID'])->assertJsonValidationErrorFor('method');
    ($this->enroll)($course, ['charge' => 'PAID', 'method' => 'ONLINE'])->assertJsonValidationErrorFor('method');
    ($this->enroll)($course, ['charge' => 'OTRO'])->assertJsonValidationErrorFor('charge');
    expect(School::db()->table('enrollments')->where('course_id', $course)->count())->toBe(0);
    ($this->enroll)($course, ['charge' => 'PAID', 'method' => 'CASH'])->assertOk();
    expect(array_map(fn (object $o): array => [$o->status, $o->method, $o->total, $o->kind], ($this->orders)()))->toBe([['PAID', 'CASH', '495.00', 'NORMAL']])->and(($this->open)($course))->toHaveCount(5)->and(($this->said)('sale.registered'))->toBe([$this->admin]);
    ($this->enroll)($course, ['charge' => 'FREE'], 'eva')->assertOk();
    expect(($this->orders)('eva'))->toBe([])->and(($this->open)($course, 'eva'))->toHaveCount(5)->and(($this->said)('sale.exempted'))->toBe([$this->admin]);
    expect(implode(' ', array_column($this->school->call('GET', '/audit')->assertOk()->json('data'), 'what')))->toContain('exoneró del pago a')->toContain('«Verano»');
});

it('un docente matricula, pero no perdona el pago', function (): void {
    $course = ($this->course)();
    School::asSystem(fn ($db) => $db->table('course_teachers')->insertOrIgnore(['tenant_id' => $this->school->tenant, 'course_id' => $course, 'user_id' => $this->docente]));
    ($this->as)('docente');
    foreach ([['charge' => 'FREE'], ['charge' => 'PAID', 'method' => 'CASH']] as $more) {
        ($this->enroll)($course, $more)->assertForbidden();
    }
    ($this->enroll)($course)->assertOk();
    expect(($this->orders)())->toHaveCount(4);
});

it('quien ya compró, o ya lo había pedido, no debe dos veces', function (): void {
    $course = ($this->course)();
    foreach (['luis' => 4, 'eva' => 1] as $who => $parts) {
        ($this->as)($who);
        $this->school->call('POST', "/catalog/$course", ['parts' => $parts])->assertCreated();
    }
    ($this->as)('admin');
    // Luis pidió por módulos: son esas mismas cuotas. Eva pidió todo junto: pasa a cuotas
    ($this->enroll)($course)->assertOk();
    ($this->enroll)($course, [], 'eva')->assertOk();
    expect(array_column(($this->orders)(), 'status'))->toBe(['PENDING', 'PENDING', 'PENDING', 'PENDING'])->and(($this->open)($course))->toBe([])
        ->and(array_column(($this->orders)('eva'), 'status'))->toBe(['CANCELLED', 'PENDING', 'PENDING', 'PENDING', 'PENDING']);
    // Pagó una, salió y vuelve: sigue con lo suyo; exonerarlo deja de cobrarle lo que falta
    ($this->pay)(0)->assertNoContent();
    $this->school->call('DELETE', "/courses/$course/participants/$this->luis")->assertNoContent();
    ($this->enroll)($course, ['charge' => 'FREE'])->assertOk();
    expect(array_column(($this->orders)(), 'status'))->toBe(['PAID', 'CANCELLED', 'CANCELLED', 'CANCELLED'])->and(($this->open)($course))->toHaveCount(5);
});

it('por sección o con una lista también se elige, y quien ya estaba adentro no cambia', function (): void {
    $course = ($this->course)(sells: false);
    ($this->enroll)($course, [], 'eva')->assertOk();
    ($this->price)($course)->assertOk();
    $group = $this->school->call('POST', '/groups', ['name' => 'Tarde'])->json('data.id');
    $this->school->call('POST', "/groups/$group/members", ['student_ids' => [$this->eva]])->assertOk();
    $this->school->call('POST', "/courses/$course/groups", ['group_id' => $group])->assertOk();
    // Eva entró cuando no se cobraba: conserva todo
    expect(($this->orders)('eva'))->toBe([])->and(($this->open)($course, 'eva'))->toHaveCount(5);
    $this->school->call('POST', "/groups/$group/members", ['student_ids' => [$this->luis]])->assertOk();
    expect(($this->orders)())->toHaveCount(4);

    $send = fn (string $row, array $more = []) => $this->school->call('POST', '/people/import', ['signed' => '1', 'file' => UploadedFile::fake()->createWithContent('l.csv', "Nombres;Apellidos;Fecha de nacimiento;Correo;Código;Sección;Curso\n$row;;Verano"), ...$more]);
    $send('Nora;Nueva;01/01/1990;nora@ejemplo.test;')->assertStatus(409)->assertJsonPath('code', 'CHOOSE_CHARGE');
    expect(School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('email', 'nora@ejemplo.test')->exists())->toBeFalse();
    $send('Nora;Nueva;01/01/1990;nora@ejemplo.test;', ['charge' => 'MODULES'])->assertOk()->assertJsonPath('data.courses.0.added', 1);
    $this->nora = School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('email', 'nora@ejemplo.test')->value('id');
    expect(($this->orders)('nora'))->toHaveCount(4);
});

it('un curso que no vende módulos sigue igual', function (): void {
    $course = ($this->course)(sells: false);
    ($this->enroll)($course)->assertOk();
    $this->school->call('PUT', "/sales/offers/$course", ['price' => '300', 'parts' => 3, 'listed' => true])->assertOk();
    ($this->enroll)($course, [], 'eva')->assertOk();
    foreach (['luis', 'eva'] as $who) {
        expect(($this->orders)($who))->toBe([])->and(($this->open)($course, $who))->toHaveCount(5);
    }
});

it('un módulo de muestra se abre sin pago', function (): void {
    $course = ($this->course)();
    $modules = array_column($this->school->call('GET', "/sales/offers/$course")->json('data.modules.modules'), null, 'title');
    $opens = array_column($modules, 'part', 'id');
    ($this->enroll)($course)->assertOk();
    $sample = $modules['Módulo 4']['id'];
    ($this->price)($course, ['amounts' => ['150', '150'], 'opens' => [...$opens, $sample => 0], 'samples' => [$sample]])->assertOk()->assertJsonPath('data.modules.modules.4', ['id' => $sample, 'title' => 'Módulo 4', 'part' => 0, 'free' => true]);
    ($this->enroll)($course, [], 'eva')->assertOk();
    // A quien entró antes y a quien entra después
    expect(($this->open)($course))->toBe(['Módulo 4'])->and(($this->open)($course, 'eva'))->toBe(['Módulo 4']);
});

it('pagar antes abre antes, salvo que el curso lleve su propio ritmo', function (): void {
    $course = ($this->course)();
    ($this->enroll)($course)->assertOk();
    ($this->pay)(0);
    ($this->pay)(1);
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1', 'Módulo 2']);

    ($this->price)($course, ['may_advance' => false])->assertOk()->assertJsonPath('data.modules.may_advance', false);
    ($this->enroll)($course, [], 'eva')->assertOk();
    ($this->pay)(0, 'eva');
    ($this->pay)(1, 'eva');
    expect(($this->open)($course, 'eva'))->toBe(['Bienvenida', 'Módulo 1']);
    // Y se le dice por qué
    expect(($this->learn)($course, 'eva')['sections'][2]['module'])->toMatchArray(['reason' => 'MODULE', 'at' => '2027-02-04', 'company' => false, 'part' => 1, 'paid' => true, 'order' => null, 'needs' => ['item' => null, 'on' => '2027-02-04', 'any' => false]]);
    // A Luis no le cambia lo que ya tenía
    expect(($this->open)($course))->toBe(['Bienvenida', 'Módulo 1', 'Módulo 2']);
    $this->travelTo('2027-02-04 15:00:00');
    ($this->as)('admin');
    expect(($this->open)($course, 'eva'))->toBe(['Bienvenida', 'Módulo 1', 'Módulo 2']);
});

it('adelantar la cuota no salta el orden', function (): void {
    $course = ($this->course)(['in_order' => true]);
    ($this->enroll)($course)->assertOk();
    foreach ([0, 1, 2] as $n) {
        ($this->pay)($n);
    }
    expect(($this->open)($course))->toBe(['Bienvenida'])->and(($this->learn)($course)['sections'][3]['module']['reason'])->toBe('PREVIOUS');
});

it('quien dicta el curso no lo compra, y si ya lo había pedido su pago no se da por bueno', function (): void {
    $course = ($this->course)();
    $teach = fn () => School::asSystem(fn ($db) => $db->table('course_teachers')->insertOrIgnore(['tenant_id' => $this->school->tenant, 'course_id' => $course, 'user_id' => $this->luis]));
    ($this->as)('luis');
    $order = $this->school->call('POST', "/catalog/$course", ['parts' => 1])->assertCreated()->json('data.id');
    $teach();
    $this->school->call('POST', "/catalog/$course", ['parts' => 1])->assertJsonValidationErrorFor('course');
    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/confirm", ['method' => 'CASH'])->assertJsonValidationErrorFor('order');
    $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $course, 'bundle' => false, 'modules' => true, 'paid' => 1, 'method' => 'CASH'])->assertJsonValidationErrorFor('student_id');
    expect(array_column(($this->orders)(), 'status'))->toBe(['PENDING']);

    // En línea el dinero ya entró: queda pagado, no se le dice que entre y la institución lo revisa
    app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => DB::transaction(fn () => app(Orders::class)->paidOnline($order, 'chr_1'))));
    $told = fn (string $who): string => School::db()->table('notifications')->where('tenant_id', $this->school->tenant)->where('user_id', $this->$who)->where('template_code', 'SALE')->pluck('payload')->implode(' ');
    expect(($this->orders)()[0]->status)->toBe('PAID')->and($told('admin'))->toContain('chr_1')->and($told('luis'))->not->toContain('Ya puedes entrar');
});

it('matriculado para otro día, sus cuotas cuentan desde ese día y nadie le recuerda antes', function (): void {
    $course = ($this->course)(['first_part' => 'SAME_DAY']);
    // Eva ya lo había pedido: sus fechas también pasan a ese día
    ($this->as)('eva');
    $this->school->call('POST', "/catalog/$course", ['parts' => 4])->assertCreated();
    ($this->as)('admin');
    foreach (['luis', 'eva'] as $who) {
        ($this->enroll)($course, ['starts_on' => '2027-02-10'], $who)->assertOk();
        expect(array_column(($this->orders)($who), 'due_on'))->toBe(['2027-02-10', '2027-02-10', '2027-03-10', '2027-04-10']);
    }
    $reminded = fn (): int => School::db()->table('notifications')->where('user_id', $this->luis)->where('template_code', 'SALE')->count();
    foreach (['2027-01-05' => 0, '2027-02-07' => 0, '2027-02-10' => 2] as $day => $count) {
        $this->travelTo("$day 15:00:00");
        app()->call([new RemindInstallments, 'handle']);
        expect($reminded())->toBe($count);
    }
});

it('lo que debía a mano se cierra al quedar cubierto por un paquete o por su empresa', function (): void {
    $course = ($this->course)();
    $other = ($this->course)(sells: false);
    $bundle = $this->school->call('POST', '/sales/bundles', ['title' => 'Todo', 'summary' => null, 'price' => '500', 'parts' => 1, 'listed' => true, 'courses' => [$course, $other]])->assertOk()->json('bundles.0.id');
    ($this->enroll)($course)->assertOk();
    $order = $this->school->call('POST', '/sales', ['student_id' => $this->luis, 'product_id' => $bundle, 'bundle' => true, 'amount' => '500', 'method' => 'CASH'])->assertCreated()->json('data.id');
    expect(array_column(($this->orders)(), 'status'))->toBe(['CANCELLED', 'CANCELLED', 'CANCELLED', 'CANCELLED', 'PAID'])->and(($this->open)($course))->toHaveCount(5);
    // Su sitio depende ahora del paquete: al anularlo, sale
    $this->school->call('POST', "/sales/$order/annul", ['reason' => 'Devuelto.'])->assertOk();
    ($this->as)('luis');
    $this->school->call('GET', "/learn/courses/$course")->assertNotFound();

    // Eva ya avisó que pagó el paquete: a mano no nace otra deuda, y el curso espera esa confirmación
    ($this->as)('eva');
    $paid = $this->school->call('POST', "/catalog/bundles/$bundle", ['parts' => 1])->assertCreated()->json('data.id');
    $this->school->call('POST', "/purchases/$paid/payment", ['method' => 'YAPE', 'reference' => 'OP-3'])->assertOk();
    ($this->as)('admin');
    ($this->enroll)($course, [], 'eva')->assertOk();
    expect(($this->orders)('eva'))->toHaveCount(1)->and(($this->open)($course, 'eva'))->toBe([]);
    $this->school->call('POST', "/sales/$paid/confirm")->assertOk();
    expect(($this->open)($course, 'eva'))->toHaveCount(5);

    // La empresa que lo inscribe paga por él
    ($this->enroll)($course)->assertOk();
    $company = $this->school->call('POST', '/sales/companies', ['name' => 'Minera Sur'])->json('data.id');
    $this->school->call('POST', "/sales/companies/$company/deals", ['product_id' => $course, 'bundle' => '0', 'amount' => '400', 'signed' => '1', 'file' => UploadedFile::fake()->createWithContent('l.csv', "Nombres;Apellidos;Fecha de nacimiento;Correo;Código\nL;P;;luis@ejemplo.test;")])->assertOk();
    expect(array_count_values(array_column(($this->orders)(), 'status')))->toBe(['CANCELLED' => 8, 'REFUNDED' => 1])->and(($this->open)($course))->toHaveCount(5);
});

it('con la clave se entra, pero se debe igual: cada pago abre su módulo', function (): void {
    $course = ($this->course)();
    $this->school->call('PUT', "/courses/$course", ['enroll_key' => 'verano'])->assertOk();
    ($this->as)('luis');
    $this->school->call('POST', '/learn/courses/join', ['key' => 'VERANO'])->assertCreated();
    $orders = ($this->orders)();
    expect(array_column($orders, 'status'))->toBe(['PENDING', 'PENDING', 'PENDING', 'PENDING'])->and(array_unique(array_column($orders, 'created_by')))->toBe([$this->luis]);
    ($this->as)('admin');
    expect(($this->open)($course))->not->toContain('Módulo 1', 'Módulo 2');
    ($this->pay)(0)->assertNoContent();
    expect(($this->open)($course))->toContain('Módulo 1')->not->toContain('Módulo 2');
});

it('de la lista de espera con clave también se entra debiendo, y sin módulos a la venta la clave sigue igual', function (): void {
    $course = ($this->course)();
    $this->school->call('PUT', "/courses/$course", ['enroll_key' => 'verano', 'seats' => 1])->assertOk();
    ($this->enroll)($course, who: 'eva')->assertOk();
    ($this->as)('luis');
    $this->school->call('POST', '/learn/courses/wait', ['key' => 'verano'])->assertCreated();
    ($this->as)('admin');
    // Avanza sin que haya nadie en la petición: la tarea programada
    School::db()->table('courses')->where('tenant_id', $this->school->tenant)->where('id', $course)->update(['seats' => 2]);
    app()->call([new AdvanceWaitlists, 'handle']);
    expect(array_column(($this->orders)(), 'status'))->toBe(['PENDING', 'PENDING', 'PENDING', 'PENDING']);

    $free = ($this->course)(sells: false);
    $this->school->call('PUT', "/courses/$free", ['enroll_key' => 'libre'])->assertOk();
    ($this->as)('luis');
    $this->school->call('POST', '/learn/courses/join', ['key' => 'libre'])->assertCreated();
    ($this->as)('admin');
    expect(($this->orders)())->toHaveCount(4)->and(($this->open)($free))->toContain('Módulo 1', 'Módulo 4');
});
