<?php

declare(strict_types=1);

use App\Modules\Tenancy\Application\Contracts\Look;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    $this->details = ['name' => 'Constructora Kuntur', 'legal_name' => 'Kuntur S.A.C.', 'tax_id' => '20512345678', 'address' => 'Av. Grau 100', 'contact_email' => 'Hola@Ejemplo.test', 'contact_phone' => '01 555 1234',
        'timezone' => 'America/Bogota', 'open_signup' => true, 'google_login' => false, 'idle_minutes' => 30];
    $this->save = fn (array $change = []) => $this->school->call('PUT', '/institution/details', [...$this->details, ...$change]);
    $this->out = fn () => $this->school->call('DELETE', '/session');
    $this->google = function (): void {
        config(['services.google' => ['client_id' => 'cliente', 'client_secret' => 'secreto']]);
        School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['google_login' => true]);
    };
    /** Va a Google y vuelve con lo que Google contesta. */
    $this->enter = function (string $email, array $claims = [], string $from = 'http://x.test') {
        $url = $this->school->call('POST', '/session/google', ['from' => $from])->assertOk()->json('data.url');
        parse_str((string) parse_url($url, PHP_URL_QUERY), $asked);
        $claims = ['aud' => 'cliente', 'iss' => 'https://accounts.google.com', 'exp' => time() + 600, 'nonce' => $asked['nonce'], 'email' => $email, 'email_verified' => true, ...$claims];
        $this->answer = ['id_token' => 'x.'.rtrim(strtr(base64_encode((string) json_encode($claims)), '+/', '-_'), '=').'.x'];
        Http::fake(['oauth2.googleapis.com/*' => fn () => Http::response($this->answer)]);

        return $this->school->call('POST', '/session/google/enter', ['code' => 'abc', 'state' => $asked['state']]);
    };
});

it('el administrador cambia el nombre y los datos, y queda en la auditoría', function (): void {
    $this->school->asAdmin();
    ($this->save)()->assertOk()->assertJsonPath('data.name', 'Constructora Kuntur')->assertJsonPath('data.contact_email', 'hola@ejemplo.test')->assertJsonPath('google_ready', false);
    $this->school->call('GET', '/institution')->assertJsonPath('data.name', 'Constructora Kuntur')->assertJsonPath('data.signup', true)->assertJsonPath('data.idle_minutes', 30)
        ->assertJsonPath('data.legal', ['name' => 'Kuntur S.A.C.', 'tax_id' => '20512345678', 'address' => 'Av. Grau 100']);
    ($this->save)()->assertOk();
    expect($this->school->audit($this->school->tenant))->toBe(['institution.details_changed']);
});

it('no guarda datos mal escritos', function (string $field, mixed $value): void {
    $this->school->asAdmin();
    ($this->save)([$field => $value])->assertJsonValidationErrorFor($field);
})->with([['name', ''], ['tax_id', '123'], ['tax_id', '99512345678'], ['contact_email', 'hola'], ['contact_phone', 'llámame'], ['timezone', 'Marte/Olimpo'], ['idle_minutes', 5], ['idle_minutes', 600]]);

it('un docente no cambia los datos, y nadie toca otra institución', function (): void {
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    ($this->save)()->assertForbidden();
    $other = School::db()->table('tenants')->where('id', '<>', $this->school->tenant)->orderBy('id')->value('name');
    ($this->out)();
    $this->school->asAdmin();
    ($this->save)()->assertOk();
    expect(School::db()->table('tenants')->where('id', '<>', $this->school->tenant)->orderBy('id')->value('name'))->toBe($other);
});

it('cierra la sesión tras los minutos sin uso que eligió', function (): void {
    $this->school->asAdmin();
    ($this->save)()->assertOk();
    $this->school->call('GET', '/session')->assertOk();
    expect(config('session.lifetime'))->toBe(30);
    $cookie = collect($this->school->call('GET', '/session')->headers->getCookies())->first(fn ($c): bool => $c->getName() === config('session.cookie'));
    expect($cookie->getMaxAge())->toBeLessThanOrEqual(1800);
});

it('cualquiera crea su cuenta cuando está abierto, y la activa desde su correo', function (): void {
    $data = ['first_name' => 'Rosa', 'last_name' => 'Quispe', 'email' => 'Rosa@Ejemplo.test', 'birth_date' => '2000-05-10'];
    $this->school->call('POST', '/signup', $data)->assertNotFound();
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['open_signup' => true]);
    $this->school->call('POST', '/signup', [...$data, 'email' => 'x'])->assertJsonValidationErrorFor('email');
    $this->school->call('POST', '/signup', [...$data, 'first_name' => '<b>'])->assertJsonValidationErrorFor('first_name');
    $this->school->call('POST', '/signup', $data)->assertStatus(202);
    $person = School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('email', 'rosa@ejemplo.test')->sole();
    expect($person->status)->toBe('INVITED')->and(School::linkSentTo('rosa@ejemplo.test'))->not->toBeNull()->and($this->school->audit($person->id))->toContain('person.signed_up');

    // El mismo correo responde igual y no crea otra persona ni cambia la que ya está
    $this->school->call('POST', '/signup', [...$data, 'first_name' => 'Otra'])->assertStatus(202);
    expect(School::db()->table('users')->where('tenant_id', $this->school->tenant)->where('email', 'rosa@ejemplo.test')->pluck('first_name')->all())->toBe(['Rosa']);
    $this->school->call('POST', '/signup', $data)->assertStatus(202);
    $this->school->call('POST', '/signup', $data)->assertStatus(429);
});

it('un menor crea su cuenta pero espera la autorización de su familia', function (): void {
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['open_signup' => true]);
    $this->school->call('POST', '/signup', ['first_name' => 'Leo', 'last_name' => 'Paz', 'email' => 'leo@ejemplo.test', 'birth_date' => now()->subYears(10)->toDateString()])->assertStatus(202);
    expect(School::db()->table('users')->where('email', 'leo@ejemplo.test')->where('tenant_id', $this->school->tenant)->exists())->toBeTrue()->and(School::linkSentTo('leo@ejemplo.test'))->toBeNull();
});

it('en un jardín no se abre el registro', function (): void {
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'KINDER', 'open_signup' => true]);
    $this->school->call('GET', '/institution')->assertJsonPath('data.signup', false);
    $this->school->call('POST', '/signup', ['first_name' => 'Leo', 'last_name' => 'Paz', 'email' => 'leo@ejemplo.test', 'birth_date' => '2000-01-01'])->assertNotFound();
    $this->school->asAdmin();
    ($this->save)()->assertJsonPath('data.open_signup', false);
});

it('entra con Google quien ya tiene cuenta, y nadie más', function (): void {
    $this->school->call('POST', '/session/google', ['from' => 'http://x.test'])->assertNotFound();
    $this->school->person(email: 'ana@ejemplo.test');
    ($this->google)();
    $this->school->call('GET', '/institution')->assertJsonPath('data.google', true);
    ($this->enter)('Ana@Ejemplo.test')->assertOk()->assertJsonPath('data.role', 'STUDENT');
    $this->school->call('GET', '/session')->assertJsonPath('data.first_name', fn (string $n): bool => $n !== '');
    ($this->out)();
    ($this->enter)('nadie@ejemplo.test')->assertNotFound()->assertJsonPath('code', 'GOOGLE_UNKNOWN');
});

it('no cree en una respuesta de Google que no cuadra', function (array $claims): void {
    $this->school->person(email: 'ana@ejemplo.test');
    ($this->google)();
    ($this->enter)('ana@ejemplo.test', $claims)->assertConflict()->assertJsonPath('code', 'GOOGLE_FAILED');
    $this->school->call('GET', '/session')->assertJsonPath('data', null);
})->with([[['aud' => 'otro']], [['iss' => 'https://malo.test']], [['nonce' => 'x']], [['exp' => 1]], [['email_verified' => false]]]);

it('el código de Google no sirve en otro navegador ni dos veces', function (): void {
    $this->school->person(email: 'ana@ejemplo.test');
    ($this->google)();
    $state = null;
    $url = $this->school->call('POST', '/session/google', ['from' => 'https://malo.test'])->json('data.url');
    parse_str((string) parse_url($url, PHP_URL_QUERY), $asked);
    // Google vuelve al dominio principal, y de ahí solo a su institución
    $this->get('http://nexoskill.test/api/v1/google/callback?code=abc&state='.urlencode($asked['state']))->assertRedirectContains("{$this->school->slug}.")->assertRedirectContains('#google=abc');
    $this->get('http://nexoskill.test/api/v1/google/callback?code=abc&state=inventado')->assertRedirect('/');
    $this->flushSession();
    Http::fake();
    $this->school->call('POST', '/session/google/enter', ['code' => 'abc', 'state' => $asked['state']])->assertConflict();
    Http::assertNothingSent();
});

it('quien administra confirma con su teléfono aunque entre con Google', function (): void {
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    ($this->google)();
    ($this->enter)('admin@ejemplo.test')->assertOk()->assertJsonPath('data.second_step', true);
    $this->school->call('GET', '/session')->assertJsonPath('data', null);
    $this->school->code()->assertOk();
});

it('sin marca propia en su plan se ve con el aspecto de su tipo, y no puede dársela', function (): void {
    $this->school->asAdmin();
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#123456', 'look' => ['font' => 'Lora', 'areas' => 'BRAND']])->assertOk()->assertJsonPath('data.look.areas', 'BRAND');
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['own_brand' => false]);
    $this->school->call('GET', '/institution')->assertJsonPath('data.own_brand', false)->assertJsonPath('data.look', Look::of(null));
    $this->school->call('PUT', '/institution/appearance', ['brand_color' => '#654321', 'look' => ['font' => 'Nunito']])->assertOk()->assertJsonPath('data.brand_color', '#123456');
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['own_brand' => true]);
    $this->school->call('GET', '/institution')->assertJsonPath('data.look.font', 'Lora');
    $context = app(TenantContext::class);
    expect(fn () => $context->runForTenant($this->school->tenant, fn () => $context->elevate(fn () => DB::transaction(fn () => DB::table('tenant_settings')->update(['own_brand' => false])))))->toThrow(QueryException::class);
});
