<?php

declare(strict_types=1);

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PragmaRX\Google2FA\Google2FA;
use Tests\Support\School;
use Tests\Support\World;
use Tests\TestCase;

const PLATFORM = 'http://admin.nexoskill.test/api/v1/platform';

function platformAdmin(?string $secret = null): PlatformAdmin
{
    $admin = new PlatformAdmin(['email' => Str::random(8).'@nexoskill.test', 'full_name' => 'Equipo', 'password_hash' => 'clave-de-prueba']);
    $admin->email = mb_strtolower($admin->email);
    $admin->two_factor_secret_enc = $secret;
    $admin->save();

    return $admin->refresh();
}

/** Como si hubiera pasado los dos pasos del ingreso. */
function asTeam(TestCase $test, PlatformAdmin $admin): TestCase
{
    return $test->actingAs($admin, 'platform')->withSession([PlatformAdmin::STAMP => $admin->refresh()->stamp()]);
}

/** @param array<string, mixed> $changes */
function institution(array $changes = []): array
{
    return ['name' => 'Colegio San Martín', 'slug' => 'c-'.Str::lower(Str::random(8)), 'listed' => true, 'own_brand' => true, 'brand_color' => '#0b6f5a', 'level' => 'KINDER', 'contact_email' => null, 'contact_phone' => null, ...$changes];
}

beforeEach(function (): void {
    $this->login = fn (PlatformAdmin $admin, string $password = 'clave-de-prueba'): TestResponse => $this->postJson(PLATFORM.'/session', ['email' => $admin->email, 'password' => $password]);
    $this->code = fn (string $code): TestResponse => $this->postJson(PLATFORM.'/session/code', ['code' => $code]);
});

it('la primera vez vincula el teléfono y después solo pide el código', function (): void {
    $admin = platformAdmin();
    $setup = ($this->login)($admin)->assertOk()->json('data.setup');
    expect($setup['qr'])->toContain('<svg');

    // Con la contraseña sola todavía no se entra
    $this->getJson(PLATFORM.'/institutions')->assertUnauthorized();
    $this->getJson(PLATFORM.'/session')->assertExactJson(['data' => null]);

    ($this->code)((new Google2FA)->getCurrentOtp($setup['secret']))->assertOk()->assertJsonPath('data.email', $admin->email);
    $this->getJson(PLATFORM.'/institutions')->assertOk();

    // Se guarda cifrado
    $stored = DB::connection('pgsql_platform')->table('platform_admins')->where('id', $admin->id)->value('two_factor_secret_enc');
    expect($stored)->not->toContain($setup['secret'])->and($admin->refresh()->two_factor_secret_enc)->toBe($setup['secret']);

    $this->deleteJson(PLATFORM.'/session')->assertNoContent();
    Auth::forgetGuards();
    $this->getJson(PLATFORM.'/institutions')->assertUnauthorized();
    ($this->login)($admin)->assertOk()->assertJsonPath('data.setup', null);
});

it('la sesión tiene su propia cookie, solo para esta dirección, y vence a los 30 minutos', function (): void {
    $cookie = $this->getJson(PLATFORM.'/session')->assertOk()->getCookie('nexo_plataforma', false);

    expect($cookie?->getDomain())->toBeNull()
        ->and($cookie?->isHttpOnly())->toBeTrue()
        ->and($cookie?->getSameSite())->toBe('strict')
        // Lo que dura guardada en el servidor, que es lo que cuenta
        ->and((new ReflectionProperty(ArraySessionHandler::class, 'minutes'))->getValue(app('session.store')->getHandler()))->toBe(30);
});

it('un código no sirve dos veces ni si es incorrecto', function (): void {
    $admin = platformAdmin($secret = (new Google2FA)->generateSecretKey(32));
    $code = (new Google2FA)->getCurrentOtp($secret);

    ($this->login)($admin);
    ($this->code)($code === '000000' ? '000001' : '000000')->assertUnprocessable();
    ($this->code)($code)->assertOk();

    $this->deleteJson(PLATFORM.'/session');
    Auth::forgetGuards();
    ($this->login)($admin);
    ($this->code)($code)->assertUnprocessable();
});

it('responde igual si el correo no existe o la contraseña es incorrecta', function (): void {
    $admin = platformAdmin();
    $wrong = ($this->login)($admin, 'incorrecta')->assertUnprocessable()->json();
    $unknown = $this->postJson(PLATFORM.'/session', ['email' => 'nadie@nexoskill.test', 'password' => 'incorrecta'])->assertUnprocessable()->json();

    expect($unknown)->toBe($wrong);
});

it('bloquea por un tiempo tras 5 contraseñas o 5 códigos fallidos', function (): void {
    $admin = platformAdmin($secret = (new Google2FA)->generateSecretKey(32));

    ($this->login)($admin);
    foreach (range(1, 5) as $_) {
        ($this->code)('123456');
    }
    ($this->code)((new Google2FA)->getCurrentOtp($secret))->assertStatus(429);

    foreach (range(1, 4) as $_) {
        ($this->login)($admin, 'incorrecta')->assertUnprocessable();
    }
    ($this->login)($admin)->assertStatus(429);
});

it('quien no completó el segundo paso a tiempo empieza de nuevo', function (): void {
    ($this->login)(platformAdmin());
    $this->travel(11)->minutes();

    ($this->code)('123456')->assertStatus(409)->assertJsonPath('code', 'LOGIN_EXPIRED');
});

it('suspender a alguien del equipo lo saca de inmediato', function (): void {
    $admin = platformAdmin();
    asTeam($this, $admin)->getJson(PLATFORM.'/institutions')->assertOk();

    DB::connection('pgsql_platform')->table('platform_admins')->where('id', $admin->id)->update(['status' => 'SUSPENDED']);
    Auth::forgetGuards();
    asTeam($this, $admin->refresh())->getJson(PLATFORM.'/institutions')->assertUnauthorized();
});

it('cambiar la contraseña o el teléfono de alguien del equipo cierra las sesiones que tenía', function (string $column): void {
    $admin = platformAdmin();
    asTeam($this, $admin)->getJson(PLATFORM.'/institutions')->assertOk();

    $admin->{$column} = 'algo-nuevo-y-largo';
    $admin->save();
    Auth::forgetGuards();
    $this->actingAs($admin->refresh(), 'platform')->getJson(PLATFORM.'/institutions')->assertUnauthorized();
    $this->getJson(PLATFORM.'/session')->assertExactJson(['data' => null]);
})->with(['password_hash', 'two_factor_secret_enc']);

it('la administración no existe en la dirección de una institución', function (): void {
    $world = new World;
    asTeam($this, platformAdmin());

    $this->getJson("http://{$world->slug}.nexoskill.test/api/v1/platform/institutions")->assertNotFound();
});

it('sin ingresar no se puede hacer nada', function (string $method, string $path): void {
    $this->json($method, PLATFORM.$path, institution())->assertUnauthorized();
})->with([
    ['GET', '/institutions'], ['POST', '/institutions'], ['PUT', '/institutions/'.Str::uuid()],
    ['POST', '/institutions/'.Str::uuid().'/suspend'], ['POST', '/institutions/'.Str::uuid().'/reactivate'],
]);

it('crea una institución que abre al instante, y queda en la auditoría quién lo hizo', function (): void {
    $admin = platformAdmin();
    $data = institution(['slug' => 'Colegio-'.Str::random(6), 'contact_email' => 'Hola@Colegio.test']);
    $created = asTeam($this, $admin)->postJson(PLATFORM.'/institutions', $data)->assertCreated()->json('data');

    expect($created['slug'])->toBe(mb_strtolower($data['slug']))->and($created['contact_email'])->toBe('hola@colegio.test');
    $this->getJson("{$created['url']}/api/v1/institution")->assertOk()->assertJsonPath('data.brand_color', '#0b6f5a')->assertJsonPath('data.level', 'KINDER');

    $audit = DB::connection('pgsql_platform')->table('audit_events')->where('tenant_id', $created['id'])->sole();
    expect([$audit->action, $audit->platform_admin_id])->toBe(['institution.created', $admin->id]);
});

it('rechaza datos que no sirven', function (array $changes, string $field): void {
    asTeam($this, platformAdmin())->postJson(PLATFORM.'/institutions', institution($changes))->assertJsonValidationErrorFor($field);
})->with([
    'sin nombre' => [['name' => ' '], 'name'],
    'dirección reservada' => [['slug' => 'admin'], 'slug'],
    'dirección con espacios' => [['slug' => 'san martin'], 'slug'],
    'color inventado' => [['brand_color' => 'red;}'], 'brand_color'],
    'nivel inventado' => [['level' => 'POSTGRADO'], 'level'],
    'correo inválido' => [['contact_email' => 'hola'], 'contact_email'],
    'nombre que no es texto' => [['name' => ['x']], 'name'],
]);

it('no repite una dirección', function (): void {
    $data = institution();
    asTeam($this, platformAdmin())->postJson(PLATFORM.'/institutions', $data)->assertCreated();
    $this->postJson(PLATFORM.'/institutions', [...$data, 'slug' => mb_strtoupper($data['slug'])])->assertJsonValidationErrorFor('slug');
});

it('edita los datos, pero no la dirección', function (): void {
    $created = asTeam($this, platformAdmin())->postJson(PLATFORM.'/institutions', $data = institution())->json('data');
    $url = PLATFORM."/institutions/{$created['id']}";

    $this->putJson($url, [...$data, 'name' => 'Otro nombre', 'slug' => 'otra-direccion'])->assertOk()
        ->assertJsonPath('data.name', 'Otro nombre')->assertJsonPath('data.slug', $data['slug']);
    $this->putJson($url, [...$data, 'name' => 'Otro nombre'])->assertOk();

    // Guardar sin cambios no deja otra línea en la auditoría
    expect(DB::connection('pgsql_platform')->table('audit_events')->where('tenant_id', $created['id'])->where('action', 'institution.updated')->count())->toBe(1);
});

it('suspende con motivo y reactiva; repetir la orden no hace nada', function (): void {
    $created = asTeam($this, platformAdmin())->postJson(PLATFORM.'/institutions', institution())->json('data');
    $url = PLATFORM."/institutions/{$created['id']}";

    $this->postJson("$url/suspend", ['reason' => ''])->assertJsonValidationErrorFor('reason');
    $this->postJson("$url/suspend", ['reason' => 'No renovó'])->assertOk()->assertJsonPath('data.status', 'SUSPENDED');
    $this->postJson("$url/suspend", ['reason' => 'No renovó'])->assertOk();
    $this->getJson("{$created['url']}/api/v1/institution")->assertForbidden();
    $this->postJson("$url/reactivate", ['reason' => 'Renovó'])->assertOk();
    $this->getJson("{$created['url']}/api/v1/institution")->assertOk();

    expect(DB::connection('pgsql_platform')->table('audit_events')->where('tenant_id', $created['id'])->orderBy('created_at')->pluck('action')->all())
        ->toBe(['institution.created', 'institution.suspended', 'institution.reactivated']);
});

it('una institución que no existe responde 404', function (): void {
    asTeam($this, platformAdmin());
    $this->putJson(PLATFORM.'/institutions/'.Str::uuid(), institution())->assertNotFound();
    $this->postJson(PLATFORM.'/institutions/'.Str::uuid().'/suspend', ['reason' => 'x'])->assertNotFound();
});

it('busca por nombre o dirección, y los comodines son texto', function (): void {
    $name = 'Único '.Str::random(8);
    asTeam($this, platformAdmin())->postJson(PLATFORM.'/institutions', institution(['name' => $name]));

    $this->getJson(PLATFORM.'/institutions?q='.urlencode(mb_strtoupper($name)))->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.name', $name);
    $this->getJson(PLATFORM.'/institutions?q=%25%25')->assertJsonPath('meta.total', 0);
});

it('el comando crea a alguien del equipo y exige una contraseña larga', function (): void {
    $email = Str::lower(Str::random(8)).'@nexoskill.test';
    $ask = 'Contraseña, de 12 letras o más (no se ve al escribir)';

    $this->artisan('equipo:guardar', ['correo' => $email, '--nombre' => 'Rosa'])->expectsQuestion($ask, 'corta')->assertFailed();
    $this->artisan('equipo:guardar', ['correo' => $email, '--nombre' => 'Rosa'])->expectsQuestion($ask, 'una-clave-larga')->expectsQuestion('Escríbela otra vez', 'otra-cosa')->assertFailed();
    expect(PlatformAdmin::query()->where('email', $email)->exists())->toBeFalse();

    $this->artisan('equipo:guardar', ['correo' => $email, '--nombre' => 'Rosa'])->expectsQuestion($ask, 'una-clave-larga')->expectsQuestion('Escríbela otra vez', 'una-clave-larga')->assertSuccessful();
    $this->postJson(PLATFORM.'/session', ['email' => $email, 'password' => 'una-clave-larga'])->assertOk();
});

it('invita al primer administrador, que entra solo a su institución', function (): void {
    Mail::fake();
    $school = new School($this);
    $url = PLATFORM."/institutions/{$school->tenant}/administrators";
    $rosa = ['first_name' => 'Rosa', 'last_name' => 'Díaz', 'email' => 'rosa@ejemplo.test'];

    $this->postJson($url, $rosa)->assertUnauthorized();
    asTeam($this, $admin = platformAdmin());
    $this->postJson($url, [...$rosa, 'email' => 'x'])->assertJsonValidationErrorFor('email');
    $this->postJson($url, $rosa)->assertNoContent();
    // Repetirlo manda otro enlace, sin crear otra cuenta
    $this->postJson($url, $rosa)->assertNoContent();
    expect(School::db()->table('users')->where('tenant_id', $school->tenant)->count())->toBe(1)
        ->and(School::db()->table('audit_events')->where('tenant_id', $school->tenant)->where('platform_admin_id', $admin->id)->count())->toBe(2);
    $this->postJson(PLATFORM.'/institutions/'.Str::uuid().'/administrators', $rosa)->assertNotFound();

    $activate = fn (string $password) => $school->code($school->call('POST', '/password', ['link' => School::linkSentTo('rosa@ejemplo.test'), 'password' => $password])->assertOk()->json('data.setup.secret'));
    $activate('mi-clave-nueva')->assertOk()->assertJsonPath('data.role', 'COORDINATOR');
    asTeam($this, $admin)->postJson($url, $rosa)->assertJsonValidationErrorFor('email');

    // Perdió su teléfono y no hay otro administrador
    $this->postJson("$url/phone", ['email' => 'nadie@ejemplo.test'])->assertJsonValidationErrorFor('email');
    $this->postJson("$url/phone", ['email' => 'Rosa@ejemplo.test'])->assertNoContent();
    expect(School::db()->table('audit_events')->where('platform_admin_id', $admin->id)->pluck('action')->all())->toContain('institution.administrator_phone_forgotten');
    $school->signIn('rosa@ejemplo.test', 'mi-clave-nueva')->assertUnprocessable();
    $activate('otra-clave-larga')->assertOk();
});
