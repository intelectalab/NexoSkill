<?php

declare(strict_types=1);

use App\Modules\Platform\Infrastructure\InstitutionStore;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->db = DB::connection('pgsql_platform');
    $this->owner = platformAdmin();
    $this->open = fn (): string => app(InstitutionStore::class)->create(['name' => 'Colegio', 'slug' => Str::lower(Str::random(12)), 'listed' => false, 'own_brand' => false, 'brand_color' => '#0b6f5a', 'level' => 'SCHOOL', 'contact_email' => null, 'contact_phone' => null], $this->owner->id);
    $this->team = fn (string $method, string $path, array $data = [], ?PlatformAdmin $as = null) => asTeam($this, $as ?? $this->owner)->json($method, 'https://'.config('tenancy.admin_host')."/api/v1/platform$path", $data);
    $this->code = 'C'.Str::upper(Str::random(8));
    $this->coupon = fn (array $over = []) => ($this->team)('POST', '/plan-coupons', ['code' => $this->code, 'percent' => 20, 'max_uses' => 2, 'starts_on' => now('America/Lima')->toDateString(), 'ends_on' => now('America/Lima')->addMonth()->toDateString(), 'active' => true, ...$over]);
    $this->mine = fn (string $code): ?array => collect(($this->team)('GET', '/plan-coupons')->assertOk()->json('data'))->firstWhere('code', $code);
    $this->planId = $this->db->table('plans')->where('audience', 'INSTITUTION')->whereNull('trial_days')->value('id');
    $this->pay = fn (string $client, string $coupon = '') => ($this->team)('POST', "/clients/$client/payments", ['kind' => 'RENEW', 'plan_id' => $this->planId, 'amount' => 472, 'method' => 'YAPE', 'reference' => (string) random_int(1000, 99999999), 'paid_on' => now('America/Lima')->toDateString(), 'period' => 'MONTH', 'coupon' => $coupon]);
});

it('un cupón rebaja un pago, una vez por cliente, y la renovación vuelve al precio entero', function (): void {
    ($this->coupon)(['code' => 'A B'])->assertJsonValidationErrorFor('code');
    ($this->coupon)(['percent' => 95, 'ends_on' => '2020-01-01'])->assertJsonValidationErrors(['percent', 'ends_on']);
    ($this->coupon)(['code' => Str::lower($this->code)])->assertCreated();
    ($this->coupon)()->assertJsonPath('errors.code.0', 'Ya existe un cupón con ese código.');

    $client = ($this->open)();
    ($this->pay)($client, 'NOEXISTE')->assertJsonPath('errors.coupon.0', 'Ese cupón no existe.');
    ($this->pay)($client, $this->code)->assertSuccessful();
    // 472 con 20 % menos es un plan de 590
    expect($this->db->table('tenant_subscriptions')->where('tenant_id', $client)->value('price'))->toBe('590.00')
        ->and($this->db->table('tenant_payments')->where('tenant_id', $client)->first(['amount', 'coupon_code', 'percent_off']))->toMatchObject(['amount' => '472.00', 'coupon_code' => $this->code, 'percent_off' => 20]);
    ($this->pay)($client, $this->code)->assertJsonPath('errors.coupon.0', 'Esta institución ya usó ese cupón.');
    expect(($this->mine)($this->code))->toMatchArray(['used' => 1, 'state' => 'LIVE']);

    $second = ($this->open)();
    ($this->pay)($second, $this->code)->assertSuccessful();
    expect(($this->mine)($this->code)['state'])->toBe('USED_UP');
    ($this->pay)(($this->open)(), $this->code)->assertJsonPath('errors.coupon.0', 'Ese cupón ya se agotó.');

    // Anular el pago devuelve el uso
    $payment = $this->db->table('tenant_payments')->where('tenant_id', $second)->value('id');
    ($this->team)('POST', "/clients/$second/payments/$payment/void", ['reason' => 'Se devolvió'])->assertSuccessful();
    expect(($this->mine)($this->code)['used'])->toBe(1);
    ($this->pay)($second, $this->code)->assertSuccessful();
});

it('un cupón apagado, vencido o que no empieza no sirve', function (): void {
    ($this->coupon)()->assertCreated();
    $id = ($this->mine)($this->code)['id'];
    $client = ($this->open)();
    foreach ([[['active' => false], 'OFF', 'Ese cupón no existe.'], [['starts_on' => '2020-01-01', 'ends_on' => '2020-01-02'], 'EXPIRED', 'Ese cupón ya venció.'], [['starts_on' => now()->addDays(5)->toDateString(), 'ends_on' => now()->addDays(9)->toDateString()], 'WAITING', 'Ese cupón todavía no empieza.']] as [$over, $state, $says]) {
        ($this->team)('PUT', "/plan-coupons/$id", ['code' => $this->code, 'percent' => 20, 'max_uses' => 2, 'starts_on' => now()->toDateString(), 'ends_on' => now()->addMonth()->toDateString(), 'active' => true, ...$over])->assertOk();
        expect(($this->mine)($this->code)['state'])->toBe($state);
        ($this->pay)($client, $this->code)->assertJsonPath('errors.coupon.0', $says);
    }
});

it('la institución escribe su cupón al pedir un plan', function (): void {
    ($this->coupon)()->assertCreated();
    $school = (new School($this))->asAdmin();
    $school->call('POST', '/institution/plan/request', ['plan' => 'Business', 'coupon' => 'NADA'])->assertJsonPath('errors.coupon.0', 'Ese cupón no existe.');
    $school->call('POST', '/institution/plan/request', ['plan' => 'Business', 'message' => 'Desde marzo.', 'coupon' => Str::lower($this->code)])->assertStatus(202);
    expect((string) json_encode($this->db->table('platform_leads')->orderByDesc('created_at')->first()))->toContain($this->code);
});

it('las novedades llegan al personal, no a los alumnos', function (): void {
    ($this->team)('POST', '/news', ['title' => '', 'body' => '', 'visible' => true])->assertJsonValidationErrors(['title', 'body']);
    $title = 'Novedad '.Str::random(6);
    $id = collect(($this->team)('POST', '/news', ['title' => $title, 'body' => 'Ya puedes traer tus preguntas.', 'visible' => true])->assertCreated()->json('data'))->firstWhere('title', $title)['id'];

    $school = new School($this);
    $school->person('TEACHER', 'docente@ejemplo.test');
    $school->person(email: 'ana@ejemplo.test');
    $school->call('GET', '/news')->assertUnauthorized();
    $school->signIn('ana@ejemplo.test')->assertOk();
    $school->call('GET', '/news')->assertForbidden();
    $school->call('DELETE', '/session');
    $school->signIn('docente@ejemplo.test')->assertOk();
    expect($school->call('GET', '/news')->assertOk()->json('data.0'))->toMatchArray(['title' => $title])->not->toHaveKey('visible');

    ($this->team)('PUT', "/news/$id", ['title' => $title, 'body' => 'x', 'visible' => false])->assertOk();
    expect(array_column($school->call('GET', '/news')->json('data'), 'title'))->not->toContain($title);
    ($this->team)('DELETE', "/news/$id")->assertOk();
    ($this->team)('DELETE', "/news/$id")->assertNotFound();
});
