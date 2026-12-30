<?php

declare(strict_types=1);

use App\Modules\Sales\Application\CheckOnlinePayments;
use App\Shared\Money\Currency;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

// Una llave inventada: solo tiene la forma de las de Mercado Pago
const MP_KEY = 'APP_USR-inventada-0000000000000001';

beforeEach(function (): void {
    Mail::fake();
    Http::preventStrayRequests();
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'luis' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'ACADEMY', 'template_json' => json_encode(['off' => []])]);
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('admin');
    $this->details = function (array $changes) {
        $now = $this->school->call('GET', '/institution/details')->assertOk()->json('data');

        return $this->school->call('PUT', '/institution/details', [...$now, ...$changes]);
    };
    $this->made = function (string $title, string $price, array $more = []): string {
        $course = $this->school->call('POST', '/courses', ['title' => $title, ...$more])->assertCreated()->json('data');
        $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'LINK', 'title' => 'Inicio', 'url' => 'https://ejemplo.test/a'])->assertCreated();
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
        $this->school->call('PUT', "/sales/offers/{$course['id']}", ['price' => $price, 'parts' => 1, 'listed' => true])->assertOk();

        return $course['id'];
    };
    // Lo que contesta Mercado Pago; cada prueba lo cambia
    $this->site = 'MLA';
    $this->payments = [];
    Http::fake([
        'https://api.mercadopago.com/users/me' => fn (Request $r) => $r->hasHeader('Authorization', 'Bearer '.MP_KEY) ? Http::response(['id' => 777, 'site_id' => $this->site]) : Http::response([], 401),
        'https://api.mercadopago.com/v1/payment_methods' => fn () => Http::response([['id' => 'visa', 'payment_type_id' => 'credit_card', 'status' => 'active', 'min_allowed_amount' => 15, 'max_allowed_amount' => 5000000], ['id' => 'rapipago', 'payment_type_id' => 'ticket', 'min_allowed_amount' => 1]]),
        'https://api.mercadopago.com/checkout/preferences' => fn (Request $r) => Http::response(['id' => 'pref-1', 'init_point' => 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-1'], 201),
        'https://api.mercadopago.com/v1/payments/search*' => fn () => Http::response(['results' => $this->payments]),
    ]);
    $this->preferences = fn () => Http::recorded(fn (Request $r): bool => str_ends_with($r->url(), '/checkout/preferences'));
    $this->read = fn (Closure $see): mixed => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate($see));
});

it('una academia argentina tiene sus precios en pesos, y la otra sigue en soles', function (): void {
    ($this->details)(['country' => 'XX'])->assertJsonValidationErrorFor('country');
    ($this->details)(['country' => 'AR', 'currency' => 'ARS', 'tax_id' => '30-71234567-8'])->assertOk()->assertJsonPath('data.currency', 'ARS')->assertJsonPath('data.tax_id', '30-71234567-8')->assertJsonPath('has_sold', false);
    ($this->details)(['country' => 'PE'])->assertJsonValidationErrorFor('tax_id');
    $this->school->call('GET', '/institution')->assertJsonPath('data.currency', 'ARS')->assertJsonPath('data.country', 'AR');
    (new School($this))->call('GET', '/institution')->assertJsonPath('data.currency', 'PEN');

    // 850 000 pesos es un curso; en soles sería un error
    $course = ($this->made)('Programación', '850000');
    $this->school->call('GET', '/audit?group=sales')->assertJsonPath('data.0.what', 'puso el curso «Programación» a $ 850.000,00');
    ($this->as)('luis');
    $this->school->call('POST', "/catalog/$course", ['parts' => 1])->assertCreated();
    ($this->as)('admin');
    ($this->details)(['currency' => 'PEN'])->assertJsonValidationErrorFor('currency');
    $this->school->call('GET', '/institution/details')->assertJsonPath('has_sold', true)->assertJsonPath('data.currency', 'ARS');
});

it('en soles nada cambia: el tope, Culqi y cómo se escribe', function (): void {
    $course = ($this->made)('Álgebra', '1250.50');
    $this->school->call('PUT', "/sales/offers/$course", ['price' => '850000', 'listed' => true])->assertJsonValidationErrorFor('price');
    $this->school->call('PUT', '/sales/online', ['provider' => 'MERCADOPAGO', 'secret_key' => MP_KEY])->assertUnprocessable()->assertJsonPath('errors.secret_key.0', 'Esa cuenta cobra en ARS y tus precios están en PEN. Conecta una cuenta del país de tu institución.');
    expect(Currency::Sol->write('1250.5'))->toBe('S/ 1,250.50')->and(Currency::Argentina->write('1250.5'))->toBe('$ 1.250,50')->and(Currency::Chile->write('50000.00'))->toBe('$ 50.000')->and(Currency::Colombia->write('99999.6'))->toBe('$ 100.000');
});

it('se paga en la página de Mercado Pago, en pesos, y al volver entra al curso', function (): void {
    ($this->details)(['country' => 'AR', 'currency' => 'ARS'])->assertOk();
    $this->school->call('PUT', '/sales/online', ['provider' => 'MERCADOPAGO', 'secret_key' => 'sk_live_no'])->assertJsonValidationErrorFor('secret_key');
    $this->school->call('PUT', '/sales/online', ['provider' => 'MERCADOPAGO', 'secret_key' => 'APP_USR-otra-llave-000000000000'])->assertJsonPath('errors.secret_key.0', 'Mercado Pago no reconoce esta llave. Cópiala otra vez de tus credenciales.');
    $this->school->call('PUT', '/sales/online', ['public_key' => 'pk_live_inventada0000001', 'secret_key' => 'sk_live_inventada0000abcd'])->assertJsonValidationErrorFor('public_key');
    $saved = $this->school->call('PUT', '/sales/online', ['provider' => 'MERCADOPAGO', 'secret_key' => MP_KEY])->assertOk()->assertJsonPath('data.provider', 'MERCADOPAGO')->assertJsonPath('data.live', true)->assertJsonPath('data.least', '15.00');
    expect($saved->getContent())->not->toContain('inventada');

    $course = ($this->made)('Programación', '45000.50');
    // Un plan que la pasarela no admite se dice al crearlo
    $this->school->call('POST', '/sales/plans', ['title' => 'Chico', 'price' => '10', 'listed' => true, 'courses' => [$course]])->assertJsonPath('errors.price.0', 'Con tu pago en línea se cobra entre $ 15,00 y $ 5.000.000,00.');

    ($this->as)('luis');
    $order = $this->school->call('POST', "/catalog/$course", ['parts' => 1])->assertCreated()->json('data.id');
    $this->school->call('GET', '/purchases')->assertJsonPath('data.0.online', true);
    $this->school->call('GET', "/purchases/$order/online")->assertOk()->assertJsonPath('data.away', true);
    $url = $this->school->call('POST', "/purchases/$order/online/leave")->assertOk()->json('data.url');
    expect($url)->toStartWith('https://www.mercadopago.com.ar/');
    $asked = ($this->preferences)()->first()[0];
    $payment = $asked['external_reference'];
    expect($asked['items'][0])->toMatchArray(['unit_price' => 45000.5, 'currency_id' => 'ARS', 'quantity' => 1])->and($asked['back_urls']['success'])->toContain("/catalogo/pagar/$order?volver=1")->and($asked['binary_mode'])->toBeTrue();

    // Si vuelve sin pagar, se le lleva al mismo cobro: dos abiertos se podrían pagar los dos
    $this->school->call('POST', "/purchases/$order/online/back")->assertJsonPath('data.status', 'UNKNOWN');
    $this->school->call('POST', "/purchases/$order/online/leave")->assertJsonPath('data.url', $url);
    expect(($this->preferences)())->toHaveCount(1);

    // Un cobro con otro importe no abre nada
    $paid = ['id' => 555001, 'external_reference' => $payment, 'status' => 'approved', 'currency_id' => 'ARS', 'transaction_amount' => 45000.5];
    $this->payments = [[...$paid, 'transaction_amount' => 1]];
    $this->school->call('POST', "/purchases/$order/online/back")->assertJsonPath('data.status', 'UNKNOWN');
    $this->payments = [$paid];
    $this->school->call('POST', "/purchases/$order/online/back")->assertOk()->assertJsonPath('data.status', 'PAID');
    $this->school->call('POST', "/purchases/$order/online/back")->assertOk()->assertJsonPath('data.status', 'PAID');
    $row = ($this->read)(fn () => DB::table('sales_orders')->where('id', $order)->first());
    expect($row)->status->toBe('PAID')->method->toBe('ONLINE')->reference->toBe('555001');
    expect(($this->read)(fn () => DB::table('online_payments')->pluck('currency')->all()))->toBe(['ARS']);
    ($this->as)('admin');
    $this->school->call('POST', "/purchases/$order/online/back")->assertForbidden();
});

it('quien paga y cierra la página igual entra: se pregunta solo', function (): void {
    ($this->details)(['country' => 'AR', 'currency' => 'ARS'])->assertOk();
    $this->school->call('PUT', '/sales/online', ['provider' => 'MERCADOPAGO', 'secret_key' => MP_KEY])->assertOk();
    [$one, $two] = [($this->made)('Uno', '45000'), ($this->made)('Dos', '30000')];
    ($this->as)('luis');
    foreach ([$one, $two] as $i => $course) {
        $orders[$i] = $this->school->call('POST', "/catalog/$course", ['parts' => 1])->assertCreated()->json('data.id');
        $this->school->call('POST', "/purchases/{$orders[$i]}/online/leave")->assertOk();
    }
    $this->payments = [['id' => 9, 'external_reference' => ($this->preferences)()->first()[0]['external_reference'], 'status' => 'approved', 'currency_id' => 'ARS', 'transaction_amount' => 45000]];
    $this->travel(20)->minutes();
    dispatch_sync(new CheckOnlinePayments);
    expect(($this->read)(fn () => DB::table('sales_orders')->whereIn('id', $orders)->orderBy('number')->pluck('status')->all()))->toBe(['PAID', 'PENDING'])
        ->and(($this->read)(fn () => DB::table('online_payments')->orderByDesc('amount')->pluck('status')->all()))->toBe(['PAID', 'FAILED']);
    // El que venció sin pagarse se puede empezar otra vez
    $this->school->call('POST', "/purchases/{$orders[1]}/online/leave")->assertOk();
    expect(($this->preferences)())->toHaveCount(3);
});

it('sube varios precios a la vez, después de ver cómo quedan', function (): void {
    [$a, $b, $c] = [($this->made)('Álgebra', '100', ['category' => 'Mate']), ($this->made)('Baile', '99.90'), ($this->made)('Cálculo', '250', ['category' => 'Mate'])];
    $mate = array_column($this->school->call('GET', '/course-categories')->json('data'), 'id', 'name')['Mate'];
    $raise = fn (array $more) => $this->school->call('POST', '/sales/prices', ['percent' => 12.5, 'round' => 100, 'apply' => false, 'courses' => [], 'categories' => [], ...$more]);
    $raise(['percent' => 0])->assertJsonValidationErrorFor('percent');
    $raise(['categories' => [$mate]])->assertOk()->assertExactJson(['data' => [['id' => $a, 'title' => 'Álgebra', 'before' => '100.00', 'after' => '113.00'], ['id' => $c, 'title' => 'Cálculo', 'before' => '250.00', 'after' => '281.00']]]);
    $prices = fn (): array => array_column($this->school->call('GET', '/sales/offers')->json('data'), 'price', 'title');
    expect($prices())->toMatchArray(['Álgebra' => '100.00', 'Baile' => '99.90']);
    $raise(['apply' => true, 'round' => 0])->assertOk()->assertJsonPath('data.changed', 3);
    expect($prices())->toMatchArray(['Álgebra' => '112.50', 'Baile' => '112.39', 'Cálculo' => '281.25']);
    $raise(['apply' => true, 'percent' => -50, 'courses' => [$b]])->assertJsonPath('data.changed', 1);
    expect($prices())->toMatchArray(['Baile' => '56.00', 'Álgebra' => '112.50']);
    $this->school->call('GET', '/audit?group=sales')->assertJsonPath('data.0.what', 'cambió 1 precios a la vez, en -50 %');
});
