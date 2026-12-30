<?php

declare(strict_types=1);

use App\Modules\Sales\Application\CheckOnlinePayments;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

// Llaves inventadas: solo tienen la forma de las de Culqi
const LIVE = ['public_key' => 'pk_live_inventada0000001', 'secret_key' => 'sk_live_inventada0000abcd'];
const TRIAL = ['public_key' => 'pk_test_inventada0000001', 'secret_key' => 'sk_test_inventada0000wxyz'];
const TOKEN = 'tkn_live_inventado0000001';

beforeEach(function (): void {
    Mail::fake();
    Http::preventStrayRequests();
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'luis' => 'STUDENT', 'eva' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => []])]);
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('admin');
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->json('data.id');
    $section = $this->school->call('POST', "/courses/{$this->course}/sections", ['title' => 'Módulo 1'])->json('data.sections.0.id');
    $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $section, 'type' => 'LINK', 'title' => 'Inicio', 'url' => 'https://ejemplo.test/a'])->assertCreated();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->school->call('PUT', "/sales/offers/{$this->course}", ['price' => '120.50', 'parts' => 3, 'listed' => true])->assertOk();

    // Lo que contesta Culqi al cobrar y al preguntar; cada prueba lo cambia
    $this->answer = fn () => Http::response(['object' => 'charge', 'id' => 'chr_live_0000000000000001', 'amount' => 12050, 'outcome' => ['type' => 'venta_exitosa']], 201);
    $this->listed = [];
    Http::fake(['https://api.culqi.com/v2/charges*' => fn (Request $r) => $r->method() === 'POST' ? ($this->answer)($r) : Http::response(['data' => $this->listed])]);
    $this->connect = fn (array $keys = LIVE) => $this->school->call('PUT', '/sales/online', $keys);
    $this->buy = function (int $parts = 1): string {
        ($this->as)('luis');

        return $this->school->call('POST', "/catalog/{$this->course}", ['parts' => $parts])->assertCreated()->json('data.id');
    };
    $this->pay = fn (string $order, array $more = []) => $this->school->call('POST', "/purchases/$order/online", ['source' => TOKEN, 'email' => 'luis@ejemplo.test', ...$more]);
    // Lo que se cobra no lo lee el equipo de NexoSkill: se mira como el servidor
    $this->read = fn (Closure $see): mixed => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate($see));
    $this->order = fn (string $id): stdClass => ($this->read)(fn () => DB::table('sales_orders')->where('id', $id)->first());
    $this->tries = fn (string $order): array => ($this->read)(fn () => DB::table('online_payments')->where('order_id', $order)->orderBy('created_at')->pluck('status')->all());
    $this->inside = fn (): bool => School::db()->table('enrollments')->where('student_id', $this->luis)->where('course_id', $this->course)->where('status', 'ACTIVE')->exists();
    $this->charges = fn () => Http::recorded(fn (Request $r): bool => $r->method() === 'POST');
});

it('quien paga en línea entra al curso en el momento, y el monto lo pone el servidor', function (): void {
    ($this->connect)()->assertOk()->assertJsonPath('data.live', true)->assertJsonPath('data.secret_last', 'abcd');
    $order = ($this->buy)();
    $this->school->call('GET', '/purchases')->assertJsonPath('data.0.online', true)->assertJsonPath('data.0.checking', false);
    $this->school->call('GET', "/purchases/$order/online")->assertOk()->assertJsonPath('data.cents', 12050)->assertJsonPath('data.public_key', LIVE['public_key'])->assertJsonPath('data.title', 'Álgebra');

    ($this->pay)($order, ['amount' => 100, 'device' => 'equipo-1'])->assertOk()->assertJsonPath('data.status', 'PAID');

    $sent = ($this->charges)()->first()[0];
    expect($sent->header('Authorization')[0])->toBe('Bearer '.LIVE['secret_key'])->and($sent['amount'])->toBe(12050)->and($sent['currency_code'])->toBe('PEN')
        ->and($sent['source_id'])->toBe(TOKEN)->and($sent['antifraud_details']['device_finger_print_id'])->toBe('equipo-1')->and($sent->data())->not->toHaveKey('authentication_3DS');
    expect(($this->order)($order))->status->toBe('PAID')->method->toBe('ONLINE')->reference->toBe('chr_live_0000000000000001')->confirmed_by->toBeNull();
    expect(($this->inside)())->toBeTrue();
    $notice = School::db()->table('notifications')->where('user_id', $this->luis)->where('template_code', 'SALE')->sole();
    expect(json_encode(json_decode((string) $notice->payload), JSON_UNESCAPED_UNICODE))->toContain('Tu pago en línea')->not->toContain('confirmó');

    // Otra vez no cobra otra vez
    ($this->pay)($order)->assertJsonValidationErrorFor('order');
    expect(($this->charges)())->toHaveCount(1);
    ($this->as)('admin');
    $this->school->call('GET', '/sales?status=PAID')->assertJsonPath('data.0.method', 'ONLINE')->assertJsonPath('month.total', '120.50');
    $this->school->call('GET', '/audit')->assertOk()->assertJsonFragment(['what' => 'pagó en línea la orden N.º 1']);
});

it('la llave privada no sale del servidor', function (): void {
    $saved = ($this->connect)()->assertOk()->getContent();
    $again = $this->school->call('GET', '/sales/online')->assertOk()->getContent();
    ($this->buy)();
    $shown = $this->school->call('GET', '/purchases')->getContent();
    foreach ([$saved, $again, $shown] as $body) {
        expect($body)->not->toContain('sk_live')->not->toContain('secret_enc');
    }
    $stored = ($this->read)(fn () => DB::table('online_gateways')->value('secret_enc'));
    expect($stored)->not->toContain('inventada');
    $this->school->call('GET', '/sales/online')->assertForbidden();
    // Ni el administrador ni el equipo de NexoSkill la leen de la base
    expect(School::db()->table('online_gateways')->count())->toBe(0)
        ->and(app(TenantContext::class)->runForTenant($this->school->tenant, function (): int {
            app(TenantContext::class)->setActor($this->admin, 'COORDINATOR');

            return DB::table('online_gateways')->count();
        }))->toBe(0);
});

it('no acepta llaves mezcladas, incompletas ni que Culqi no reconozca', function (): void {
    ($this->connect)(['public_key' => LIVE['public_key'], 'secret_key' => TRIAL['secret_key']])->assertJsonValidationErrorFor('secret_key');
    ($this->connect)(['public_key' => LIVE['secret_key'], 'secret_key' => LIVE['public_key']])->assertJsonValidationErrors(['public_key', 'secret_key']);
    $this->school->call('GET', '/sales/online')->assertJsonPath('data', null);
});

it('si Culqi rechaza la llave, no se guarda', function (int $status, string $says): void {
    Http::swap(new Factory);
    Http::fake(['*' => Http::response([], $status)]);
    expect(($this->connect)()->assertJsonValidationErrorFor('secret_key')->json('errors.secret_key.0') ?? '')->toContain($says);
    $this->school->call('GET', '/sales/online')->assertJsonPath('data', null);
})->with([[401, 'no reconoce'], [500, 'no responde']]);

it('con llaves de prueba nadie paga una orden, pero la institución comprueba su conexión', function (): void {
    ($this->connect)(TRIAL)->assertOk()->assertJsonPath('data.live', false);
    $this->answer = fn () => Http::response(['id' => 'chr_test_0000000000000001', 'amount' => 300], 201);
    $this->school->call('POST', '/sales/online/test', ['source' => 'tkn_test_inventado0000001', 'email' => 'admin@ejemplo.test'])->assertOk()->assertJsonPath('data.status', 'PAID');

    $order = ($this->buy)();
    $this->school->call('GET', '/purchases')->assertJsonPath('data.0.online', false);
    $this->school->call('GET', "/purchases/$order/online")->assertNotFound();
    ($this->pay)($order)->assertNotFound();
    ($this->pay)($order, ['source' => 'tkn_test_inventado0000001'])->assertJsonValidationErrorFor('source');
    expect(($this->order)($order)->status)->toBe('PENDING')->and(($this->tries)($order))->toBe([]);

    // Con llaves reales no hay cobro de prueba
    ($this->as)('admin');
    ($this->connect)()->assertOk();
    $this->school->call('POST', '/sales/online/test', ['source' => 'tkn_test_inventado0000001', 'email' => 'admin@ejemplo.test'])->assertNotFound();
});

it('si el banco no acepta, dice por qué y se puede intentar otra vez', function (): void {
    ($this->connect)();
    $order = ($this->buy)();
    $this->answer = fn () => Http::response(['object' => 'error', 'type' => 'card_error', 'user_message' => 'Su tarjeta no tiene fondos suficientes.'], 402);
    ($this->pay)($order)->assertOk()->assertJsonPath('data', ['status' => 'FAILED', 'message' => 'Su tarjeta no tiene fondos suficientes.']);
    expect(($this->order)($order)->status)->toBe('PENDING')->and(($this->inside)())->toBeFalse();

    $this->answer = fn () => Http::response(['id' => 'chr_live_0000000000000002', 'amount' => 12050], 201);
    ($this->pay)($order)->assertJsonPath('data.status', 'PAID');
    expect(($this->tries)($order))->toBe(['FAILED', 'PAID']);
});

it('cuando el banco pide comprobar quién paga, no se cobra hasta que lo comprueba', function (): void {
    ($this->connect)();
    $order = ($this->buy)();
    $this->answer = fn (Request $r) => isset($r['authentication_3DS']) ? Http::response(['id' => 'chr_live_0000000000000003', 'amount' => 12050], 201) : Http::response(['user_message' => 'x', 'action_code' => 'REVIEW'], 200);
    ($this->pay)($order)->assertJsonPath('data.status', 'CHALLENGE');
    expect(($this->order)($order)->status)->toBe('PENDING');
    ($this->pay)($order, ['challenge' => ['eci' => '05', 'xid' => 'x', 'cavv' => 'c', 'protocolVersion' => '2.2.0', 'directoryServerTransactionId' => null]])->assertJsonPath('data.status', 'PAID');
    expect(($this->charges)()->last()[0]['authentication_3DS'])->toBe(['eci' => '05', 'xid' => 'x', 'cavv' => 'c', 'protocolVersion' => '2.2.0'])->and(($this->tries)($order))->toBe(['CHALLENGE', 'PAID']);
});

it('si se corta la respuesta, no se cobra otra vez: se le pregunta a Culqi', function (): void {
    ($this->connect)();
    $order = ($this->buy)();
    $this->answer = fn () => throw new ConnectionException('se cortó');
    ($this->pay)($order)->assertOk()->assertJsonPath('data.status', 'UNKNOWN');
    $this->school->call('GET', '/purchases')->assertJsonPath('data.0.checking', true)->assertJsonPath('data.0.online', false);
    // Mientras no se sabe, nadie la mueve
    ($this->pay)($order)->assertJsonValidationErrorFor('order');
    $this->school->call('POST', "/purchases/$order/cancel")->assertJsonValidationErrorFor('order');
    $this->school->call('POST', "/purchases/$order/payment", ['method' => 'YAPE', 'reference' => '1'])->assertJsonValidationErrorFor('order');
    expect($this->school->call('POST', "/catalog/{$this->course}", ['parts' => 2])->assertCreated()->json('data.id'))->toBe($order);
    ($this->as)('admin');
    // Quien cobra sabe en qué cuenta buscarlo
    $this->school->call('GET', '/sales?status=PENDING')->assertJsonPath('data.0.checking', true)->assertJsonPath('data.0.gateway', 'CULQI');
    $this->school->call('POST', "/sales/$order/annul", ['reason' => 'x'])->assertJsonValidationErrorFor('order');
    $this->school->call('DELETE', '/sales/online')->assertJsonValidationErrorFor('public_key');

    $payment = ($this->read)(fn () => DB::table('online_payments')->value('id'));
    $this->listed = [['id' => 'chr_live_ajeno', 'metadata' => ['payment' => 'otro'], 'source' => ['id' => 'otro'], 'outcome' => ['type' => 'venta_exitosa']],
        ['id' => 'chr_live_0000000000000004', 'metadata' => ['payment' => $payment], 'outcome' => ['type' => 'venta_exitosa']]];
    $this->travel(3)->minutes();
    dispatch_sync(new CheckOnlinePayments);
    expect(($this->order)($order))->status->toBe('PAID')->reference->toBe('chr_live_0000000000000004')->and(($this->inside)())->toBeTrue();
    dispatch_sync(new CheckOnlinePayments);
    expect(($this->tries)($order))->toBe(['PAID']);
});

it('lo que Culqi no cobró se libera a los quince minutos, no antes', function (array $listed, string $ends): void {
    ($this->connect)();
    $order = ($this->buy)();
    $this->answer = fn () => Http::response('', 502);
    ($this->pay)($order)->assertJsonPath('data.status', 'UNKNOWN');
    $this->listed = $listed;
    $this->travel(5)->minutes();
    dispatch_sync(new CheckOnlinePayments);
    expect(($this->tries)($order))->toBe(['SENT']);
    $this->travel(11)->minutes();
    dispatch_sync(new CheckOnlinePayments);
    expect(($this->tries)($order))->toBe([$ends])->and(($this->order)($order)->status)->toBe('PENDING')->and(($this->inside)())->toBeFalse();
})->with([
    'no aparece' => [[], 'FAILED'],
    'el banco lo negó' => [[['id' => 'chr_x', 'source' => ['id' => TOKEN], 'outcome' => ['type' => 'card_error', 'decline_code' => 'insufficient_funds']]], 'FAILED'],
    'no queda claro' => [[['id' => 'chr_x', 'source' => ['id' => TOKEN], 'outcome' => ['type' => 'otra_cosa']]], 'SENT'],
]);

it('si el cobro aparece cuando la orden ya se anuló, la institución se entera', function (): void {
    ($this->connect)();
    $order = ($this->buy)();
    $this->answer = fn () => Http::response('', 504);
    ($this->pay)($order);
    $this->travel(20)->minutes();
    ($this->as)('admin');
    $this->school->call('POST', "/sales/$order/annul", ['reason' => 'Se arrepintió'])->assertOk();
    $this->listed = [['id' => 'chr_live_0000000000000005', 'source' => ['id' => TOKEN], 'outcome' => ['code' => 'AUT0000']]];
    dispatch_sync(new CheckOnlinePayments);
    expect(($this->order)($order)->status)->toBe('CANCELLED')->and(($this->inside)())->toBeFalse()->and(($this->tries)($order))->toBe(['PAID']);
    expect(json_encode(School::db()->table('notifications')->where('user_id', $this->admin)->where('template_code', 'SALE')->get()))->toContain('chr_live_0000000000000005');
});

it('cada quien paga lo suyo, cuota por cuota', function (): void {
    ($this->connect)();
    $first = ($this->buy)(3);
    $this->answer = fn (Request $r) => Http::response(['id' => 'chr_live_'.$r['amount'].Str::random(6), 'amount' => $r['amount']], 201);
    ($this->as)('eva');
    ($this->pay)($first)->assertNotFound();
    $this->school->call('GET', "/purchases/$first/online")->assertNotFound();
    ($this->as)('luis');
    ($this->pay)($first)->assertJsonPath('data.status', 'PAID');
    $next = collect($this->school->call('GET', '/purchases')->json('data'))->firstWhere('part', 2);
    expect($next['online'])->toBeTrue();
    ($this->pay)($next['id'])->assertJsonPath('data.status', 'PAID');
    expect(($this->order)($next['id']))->part->toBe(2)->status->toBe('PAID');
});

it('al desconectar deja de ofrecerse, y no se prueban tarjetas sin fin', function (): void {
    ($this->connect)();
    $order = ($this->buy)();
    $this->answer = fn () => Http::response(['type' => 'card_error'], 402);
    foreach (range(1, 6) as $_) {
        ($this->pay)($order)->assertOk();
    }
    ($this->pay)($order)->assertTooManyRequests();
    // Lo suyo no le quita intentos a nadie más, y salir y entrar no le da más
    ($this->as)('eva');
    ($this->pay)($order)->assertNotFound();
    ($this->as)('luis');
    ($this->pay)($order)->assertTooManyRequests();
    ($this->as)('admin');
    $this->school->call('DELETE', '/sales/online')->assertOk()->assertJsonPath('data', null);
    ($this->as)('luis');
    $this->school->call('GET', '/purchases')->assertJsonPath('data.0.online', false);
});
