<?php

declare(strict_types=1);

use App\Modules\Sales\Application\RaiseMonthly;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    Http::preventStrayRequests();
    $this->travelTo('2027-03-01 15:00:00');
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'eva' => 'STUDENT', 'sola' => 'STUDENT', 'mama' => 'PARENT', 'otra' => 'PARENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    School::db()->table('guardian_links')->insert(['tenant_id' => $this->school->tenant, 'guardian_user_id' => $this->mama, 'student_user_id' => $this->luis, 'relationship' => 'MADRE', 'verified_at' => now()]);
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->level = fn (string $level) => School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => $level]);
    ($this->as)('admin');
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->json('data.id');
    $section = $this->school->call('POST', "/courses/{$this->course}/sections", ['title' => 'Unidad 1'])->json('data.sections.0.id');
    $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $section, 'type' => 'LINK', 'title' => 'Inicio', 'url' => 'https://ejemplo.test/a'])->assertCreated();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    foreach ([$this->luis, $this->eva] as $student) {
        School::db()->table('enrollments')->insert(['tenant_id' => $this->school->tenant, 'course_id' => $this->course, 'student_id' => $student, 'enrolled_at' => now()]);
    }
    $this->fee = ['is_on' => true, 'name' => 'Pensión', 'amount' => '350', 'due_day' => 5, 'grace_days' => 7, 'pauses' => true];
    $this->start = fn (array $more = []) => $this->school->call('PUT', '/sales/monthly', [...$this->fee, ...$more]);
    $this->rows = fn (string $query = ''): array => $this->school->call('GET', "/sales/monthly$query")->assertOk()->json('data');
    $this->of = fn (string $id): array => collect(($this->rows)())->firstWhere('student_id', $id);
    $this->morning = fn () => app()->call([new RaiseMonthly, 'handle']);
    $this->mail = fn (string $who): array => School::db()->table('notifications')->where('user_id', $who)->where('template_code', 'SALE')->orderBy('created_at')->get()->map(fn (stdClass $n): string => json_decode((string) $n->payload)->title)->all();
});

it('en un colegio paga la familia: el alumno no ve montos y su acceso no se corta', function (): void {
    ($this->level)('SCHOOL');
    ($this->start)()->assertOk()->assertJsonPath('payer', 'FAMILY')->assertJsonPath('fee.amount', '350.00')->assertJsonPath('fee.pauses', false)
        ->assertJsonPath('numbers.total', 2)->assertJsonPath('numbers.paid', 0)->assertJsonPath('numbers.owed', '700.00');
    $luis = ($this->of)($this->luis);
    expect($luis['state'])->toBe('DUE')->and($luis['due_on'])->toBe('2027-03-05')->and($luis['payers'])->toHaveCount(1)->and(($this->of)($this->eva)['payers'])->toBe([]);
    // Quien no está en ningún curso no estudia: no se le cobra
    expect(collect(($this->rows)())->firstWhere('student_id', $this->sola))->toBeNull();

    $this->travelTo('2027-03-30 15:00:00');
    ($this->as)('luis');
    $this->school->call('GET', '/monthly')->assertNotFound();
    $this->school->call('GET', "/monthly/{$luis['id']}/online")->assertNotFound();
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertJsonPath('data.on_hold', false);
    expect(json_encode($this->school->call('GET', '/calendar?from=2027-03-01&to=2027-04-01')->assertOk()->json()))->not->toContain('Pensión');

    ($this->as)('mama');
    $this->school->call('GET', "/family/{$this->luis}/monthly")->assertOk()->assertJsonPath('data.on', true)->assertJsonPath('data.due.0.state', 'LATE')->assertJsonPath('data.due.0.amount', '350.00')->assertJsonPath('data.due.0.online', false);
    // Lo de otro alumno no se mira ni se paga, aunque se sepa su número
    $this->school->call('GET', "/family/{$this->eva}/monthly")->assertNotFound();
    ($this->as)('admin');
    $eva = ($this->of)($this->eva)['id'];
    ($this->as)('mama');
    $this->school->call('GET', "/family/{$this->luis}/monthly/$eva/online")->assertNotFound();
    ($this->as)('otra');
    $this->school->call('GET', "/family/{$this->luis}/monthly")->assertNotFound();
});

it('avisa solo a quien paga: antes, el día y al vencer, una vez cada uno', function (): void {
    ($this->level)('SCHOOL');
    ($this->start)()->assertOk();
    foreach (['2027-03-02', '2027-03-03', '2027-03-05', '2027-03-06', '2027-03-07'] as $day) {
        $this->travelTo("$day 14:00:00");
        ($this->morning)();
        ($this->morning)();
    }
    expect(($this->mail)($this->mama))->toHaveCount(3)->and(($this->mail)($this->mama)[0])->toContain('Pronto vence: Pensión de marzo, de ')
        ->and(($this->mail)($this->mama)[1])->toContain('Hoy vence')->and(($this->mail)($this->mama)[2])->toContain('Venció');
    expect(($this->mail)($this->luis))->toBe([])->and(($this->mail)($this->eva))->toBe([]);
});

it('en un instituto paga el estudiante, y pasados los días de espera su acceso queda en pausa hasta que paga', function (): void {
    ($this->level)('HIGHER');
    ($this->start)(['name' => 'Mensualidad'])->assertOk()->assertJsonPath('payer', 'STUDENT')->assertJsonPath('fee.pauses', true);
    $id = ($this->of)($this->luis)['id'];
    $see = function (bool $held): void {
        ($this->as)('luis');
        $this->school->call('GET', "/learn/courses/{$this->course}")->assertOk()->assertJsonPath('data.on_hold', $held)->assertJsonPath('data.hold_month', $held);
        ($this->as)('admin');
    };
    // Vence el 5 y espera 7 días: el 12 todavía entra
    $this->travelTo('2027-03-12 15:00:00');
    $see(false);
    expect(($this->of)($this->luis)['state'])->toBe('LATE');
    $this->travelTo('2027-03-13 15:00:00');
    $see(true);
    expect(($this->of)($this->luis)['state'])->toBe('PAUSED');

    $this->school->call('POST', "/sales/monthly/$id/extend")->assertOk();
    expect(($this->of)($this->luis))->state->toBe('EXTENDED')->extended_to->toBe('2027-03-20');
    $see(false);
    $this->travelTo('2027-03-21 15:00:00');
    $see(true);

    $this->school->call('POST', "/sales/monthly/$id/pay", ['method' => 'ONLINE'])->assertJsonValidationErrorFor('method');
    $this->school->call('POST', "/sales/monthly/$id/pay", ['method' => 'YAPE', 'reference' => '1234'])->assertOk();
    $this->school->call('POST', "/sales/monthly/$id/pay", ['method' => 'YAPE'])->assertJsonValidationErrorFor('charge');
    $see(false);
    expect(($this->rows)('?show=PAID'))->toHaveCount(1)->and(($this->rows)('?show=UNPAID'))->toHaveCount(1);
    $this->school->call('GET', '/sales/monthly')->assertJsonPath('numbers.paid', 1)->assertJsonPath('numbers.collected', '350.00')->assertJsonPath('numbers.owed', '350.00');
    ($this->as)('luis');
    $this->school->call('GET', '/monthly')->assertJsonPath('data.due', [])->assertJsonPath('data.history.0.method', 'YAPE');
    ($this->as)('admin');
    $this->school->call('POST', "/sales/monthly/$id/undo")->assertOk();
    $see(true);
    // Lo que se hizo se lee en la auditoría, con el nombre de quien estudia
    expect(json_encode($this->school->call('GET', '/audit')->assertOk()->json('data'), JSON_UNESCAPED_UNICODE))->toContain('registró el pago de ')->toContain('anuló el pago de ')->toContain('le dio plazo a ')->not->toContain($this->luis);
    // Apagarlo no deja a nadie en pausa
    ($this->start)(['is_on' => false])->assertOk();
    $see(false);
});

it('cada mes pone un solo cobro, y lo que se debe de antes no desaparece', function (): void {
    ($this->level)('CENTER');
    $this->travelTo('2027-03-10 15:00:00');
    // Encendido después del día 5: nadie empieza debiendo
    ($this->start)()->assertOk()->assertJsonPath('numbers.total', 0)->assertJsonPath('first_on', '2027-04-05');
    foreach (['2027-03-28', '2027-03-29', '2027-04-01', '2027-04-02', '2027-05-01'] as $day) {
        $this->travelTo("$day 14:00:00");
        ($this->morning)();
    }
    $mine = collect(($this->rows)())->where('student_id', $this->luis);
    expect($mine->pluck('month')->sort()->values()->all())->toBe(['2027-04-01', '2027-05-01']);
    // Corregir el monto cambia lo de este mes que falta pagar, no lo de antes
    ($this->start)(['amount' => '400.50', 'due_day' => 10])->assertOk();
    $mine = collect(($this->rows)())->where('student_id', $this->luis)->keyBy('month');
    expect($mine['2027-04-01'])->amount->toBe('350.00')->due_on->toBe('2027-04-05')->and($mine['2027-05-01'])->amount->toBe('400.50')->due_on->toBe('2027-05-10');
    ($this->as)('luis');
    $days = collect($this->school->call('GET', '/calendar?from=2027-05-01&to=2027-06-01')->assertOk()->json('data'))->where('kind', 'PAYMENT')->values();
    expect($days)->toHaveCount(1)->and($days[0]['title'])->toBe('Vence: Pensión de mayo')->and($days[0]['path'])->toBe('/pagos');
});

it('la familia paga en línea a la cuenta de la institución, y no se cobra dos veces', function (): void {
    ($this->level)('KINDER');
    Http::fake(['https://api.culqi.com/v2/charges*' => fn (Request $r) => $r->method() === 'POST' ? Http::response(['object' => 'charge', 'id' => 'chr_live_0000000000000009', 'amount' => 35000], 201) : Http::response(['data' => []])]);
    $this->school->call('PUT', '/sales/online', ['public_key' => 'pk_live_inventada0000001', 'secret_key' => 'sk_live_inventada0000abcd'])->assertOk();
    ($this->start)()->assertOk();
    $id = ($this->of)($this->luis)['id'];
    ($this->as)('mama');
    $this->school->call('GET', "/family/{$this->luis}/monthly")->assertJsonPath('data.due.0.online', true);
    $this->school->call('GET', "/family/{$this->luis}/monthly/$id/online")->assertOk()->assertJsonPath('data.cents', 35000)->assertJsonPath('data.title', 'Pensión de marzo')->assertJsonPath('data.email', 'mama@ejemplo.test');
    $pay = fn () => $this->school->call('POST', "/family/{$this->luis}/monthly/$id/online", ['source' => 'tkn_live_inventado0000001', 'email' => 'mama@ejemplo.test', 'amount' => 100]);
    $pay()->assertOk()->assertJsonPath('data.status', 'PAID');
    $pay()->assertJsonValidationErrorFor('order');
    expect(Http::recorded(fn (Request $r): bool => $r->method() === 'POST'))->toHaveCount(1)->and(($this->mail)($this->mama)[0])->toContain('Pago recibido: Pensión de marzo');
    $this->school->call('GET', "/family/{$this->luis}/monthly")->assertJsonPath('data.history.0.method', 'ONLINE');
    ($this->as)('admin');
    // Lo que cobró la pasarela no se anula aquí
    $this->school->call('POST', "/sales/monthly/$id/undo")->assertJsonValidationErrorFor('charge');
    $row = app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => DB::table('monthly_charges')->where('id', $id)->sole()));
    expect($row)->reference->toBe('chr_live_0000000000000009')->confirmed_by->toBeNull();
});

it('mientras un pago en línea se comprueba, nadie lo registra a mano', function (): void {
    ($this->level)('HIGHER');
    Http::fake(['https://api.culqi.com/v2/charges*' => fn (Request $r) => $r->method() === 'POST' ? Http::response([], 500) : Http::response(['data' => []])]);
    $this->school->call('PUT', '/sales/online', ['public_key' => 'pk_live_inventada0000001', 'secret_key' => 'sk_live_inventada0000abcd'])->assertOk();
    ($this->start)()->assertOk();
    $id = ($this->of)($this->luis)['id'];
    ($this->as)('luis');
    $this->school->call('POST', "/monthly/$id/online", ['source' => 'tkn_live_inventado0000001', 'email' => 'luis@ejemplo.test'])->assertOk()->assertJsonPath('data.status', 'UNKNOWN');
    $this->school->call('GET', '/monthly')->assertJsonPath('data.due.0.checking', true)->assertJsonPath('data.due.0.online', false);
    ($this->as)('admin');
    $this->school->call('POST', "/sales/monthly/$id/pay", ['method' => 'CASH'])->assertJsonValidationErrorFor('charge');
});

it('una academia o una empresa no cobran así, y sin permiso de ventas no se entra', function (): void {
    foreach (['ACADEMY', 'COMPANY'] as $level) {
        ($this->level)($level);
        $this->school->call('GET', '/sales/monthly')->assertNotFound();
        ($this->start)()->assertNotFound();
    }
    ($this->level)('HIGHER');
    ($this->start)(['amount' => '0'])->assertJsonValidationErrorFor('amount');
    ($this->start)(['due_day' => 29])->assertJsonValidationErrorFor('due_day');
    ($this->as)('luis');
    $this->school->call('GET', '/sales/monthly')->assertForbidden();
    // Sin encender, lo dice en vez de mostrar una lista vacía
    $this->school->call('GET', '/monthly')->assertOk()->assertJsonPath('data.on', false);
});
