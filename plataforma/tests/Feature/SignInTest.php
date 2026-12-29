<?php

declare(strict_types=1);

use App\Modules\Identity\Infrastructure\AccessTokens;
use App\Modules\Identity\Mail\AccessLink;
use App\Shared\Outbox\DeliverOutbox;
use App\Shared\Security\Passwords;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use PragmaRX\Google2FA\Google2FA;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
});

it('ingresa con correo o con código, sin importar mayúsculas', function (string $identifier): void {
    $this->school->person(email: 'ana@ejemplo.test', code: 'A-1024');

    $this->school->signIn($identifier)->assertOk()->assertJsonPath('data.role', 'STUDENT');
    $this->school->call('GET', '/session')->assertJsonPath('data.first_name', 'Ana');
    $this->school->call('DELETE', '/session')->assertNoContent();
    $this->school->call('GET', '/session')->assertExactJson(['data' => null]);
})->with(['ana@ejemplo.test', ' ANA@Ejemplo.test ', 'a-1024']);

it('responde igual con una contraseña incorrecta que con alguien que no existe', function (): void {
    $this->school->person(email: 'ana@ejemplo.test');
    $wrong = $this->school->signIn('ana@ejemplo.test', 'otra')->assertUnprocessable()->json();

    expect($this->school->signIn('nadie@ejemplo.test', 'otra')->assertUnprocessable()->json())->toBe($wrong);
});

it('una cuenta no sirve en otra institución, ni con la cookie de la primera', function (): void {
    $this->school->person(email: 'ana@ejemplo.test');
    $other = new School($this);

    $other->signIn('ana@ejemplo.test')->assertUnprocessable();
    $this->school->signIn('ana@ejemplo.test')->assertOk();
    // Las pruebas comparten la sesión entre direcciones: es justo el caso de una cookie copiada
    $other->call('GET', '/session')->assertExactJson(['data' => null]);
    $other->call('GET', '/people?role=STUDENT')->assertUnauthorized();
});

it('bloquea la cuenta por un tiempo tras 6 fallos, y no a los demás', function (): void {
    $this->school->person(email: 'ana@ejemplo.test');
    $this->school->person(email: 'beto@ejemplo.test');
    foreach (range(1, 6) as $_) {
        $this->school->signIn('ana@ejemplo.test', 'incorrecta')->assertUnprocessable();
    }

    $this->school->signIn('ana@ejemplo.test')->assertStatus(429);
    $this->school->signIn('beto@ejemplo.test')->assertOk();
    $this->travel(6)->minutes();
    $this->school->signIn('ana@ejemplo.test')->assertOk();
});

it('un menor de 14 sin autorización no entra, y quien ya estaba dentro sale si se retira', function (): void {
    $child = $this->school->person(email: 'nino@ejemplo.test', birthDate: now()->subYears(10)->toDateString());
    $this->school->signIn('nino@ejemplo.test')->assertForbidden()->assertJsonPath('code', 'NEEDS_AUTHORIZATION');

    School::asSystem(fn (Connection $db) => $db->table('consents')->insert([
        'tenant_id' => $this->school->tenant, 'subject_user_id' => $child, 'granted_by_user_id' => $child, 'purpose' => 'MINOR_PROCESSING', 'document_version' => '1',
        'verification_method' => 'INSTITUTION_SIGNED', 'guardian_name' => 'x', 'guardian_relationship' => 'MADRE', 'guardian_document' => '1',
    ]));
    $this->school->signIn('nino@ejemplo.test')->assertOk();

    School::asSystem(fn (Connection $db) => $db->table('consents')->where('subject_user_id', $child)->update(['revoked_at' => now()]));
    $this->school->call('GET', '/session')->assertExactJson(['data' => null]);
});

it('una cuenta suspendida no entra, y solo lo sabe quien conoce la contraseña', function (): void {
    $id = $this->school->person(email: 'ana@ejemplo.test');
    $this->school->signIn('ana@ejemplo.test')->assertOk();
    School::db()->table('users')->where('id', $id)->update(['status' => 'SUSPENDED']);

    $this->school->call('GET', '/session')->assertExactJson(['data' => null]);
    $this->school->signIn('ana@ejemplo.test')->assertForbidden()->assertJsonPath('code', 'ACCOUNT_SUSPENDED');
    $this->school->signIn('ana@ejemplo.test', 'incorrecta')->assertUnprocessable();
});

it('recupera la contraseña con un enlace que sirve una vez', function (): void {
    $this->school->person(email: 'ana@ejemplo.test');
    $this->school->call('POST', '/password/forgot', ['email' => 'Ana@ejemplo.test'])->assertStatus(202);
    $link = School::linkSentTo('ana@ejemplo.test');

    $this->school->call('POST', '/password/link', ['link' => $link])->assertOk()->assertJsonPath('data.first_name', 'Ana');
    $this->school->call('POST', '/password', ['link' => $link, 'password' => 'corta'])->assertJsonValidationErrorFor('password');
    $this->school->call('POST', '/password', ['link' => $link, 'password' => 'una-nueva-clave'])->assertOk()->assertJsonPath('data.role', 'STUDENT');

    $this->school->call('POST', '/password', ['link' => $link, 'password' => 'otra-mas-larga'])->assertStatus(410);
    $this->school->signIn('ana@ejemplo.test')->assertUnprocessable();
    $this->school->signIn('ana@ejemplo.test', 'una-nueva-clave')->assertOk();
});

it('el enlace vence, no sirve en otra institución y uno nuevo anula al anterior', function (): void {
    $this->school->person(email: 'ana@ejemplo.test');
    $this->school->call('POST', '/password/forgot', ['email' => 'ana@ejemplo.test'])->assertStatus(202);
    $first = School::linkSentTo('ana@ejemplo.test');
    $this->school->call('POST', '/password/forgot', ['email' => 'ana@ejemplo.test'])->assertStatus(202);
    $second = School::linkSentTo('ana@ejemplo.test');

    $this->school->call('POST', '/password/link', ['link' => $first])->assertStatus(410);
    (new School($this))->call('POST', '/password/link', ['link' => $second])->assertStatus(410);
    School::db()->table('auth_tokens')->where('tenant_id', $this->school->tenant)->update(['created_at' => now()->subDay(), 'expires_at' => now()->subMinute()]);
    $this->school->call('POST', '/password/link', ['link' => $second])->assertStatus(410);
});

it('pedir el enlace responde igual exista o no el correo, y no sirve para llenar un buzón', function (): void {
    $this->school->person(email: 'ana@ejemplo.test');

    foreach (['ana@ejemplo.test', 'nadie@ejemplo.test'] as $email) {
        foreach (range(1, 3) as $_) {
            $this->school->call('POST', '/password/forgot', ['email' => $email])->assertStatus(202)->assertContent('{}');
        }
        $this->school->call('POST', '/password/forgot', ['email' => $email])->assertStatus(429);
    }

    Mail::assertSentTimes(AccessLink::class, 3);
});

it('el enlace no queda legible en la base; si el correo falla se reintenta, y al enviarse se borra', function (): void {
    $this->school->person(email: 'ana@ejemplo.test');
    $this->app->instance('mail.manager', new class
    {
        public function to(): never
        {
            throw new RuntimeException('Sin servidor de correo');
        }
    });
    Mail::clearResolvedInstances();
    $this->school->call('POST', '/password/forgot', ['email' => 'ana@ejemplo.test'])->assertStatus(202);

    $event = School::db()->table('outbox_events')->where('tenant_id', $this->school->tenant)->sole();
    expect($event->payload)->not->toContain('ana@ejemplo.test')->and($event->dispatched_at)->toBeNull()
        ->and($event->last_error)->toBe('Sin servidor de correo')->and($event->attempts)->toBe(1);

    // El reintento llega después, no enseguida
    $this->app->forgetInstance('mail.manager');
    Mail::clearResolvedInstances();
    Mail::fake();
    dispatch_sync(new DeliverOutbox);
    Mail::assertNothingSent();
    School::db()->table('outbox_events')->where('id', $event->id)->update(['available_at' => now()->subMinute()]);
    dispatch_sync(new DeliverOutbox);

    expect(School::linkSentTo('ana@ejemplo.test'))->not->toBeNull()
        ->and(School::db()->table('outbox_events')->where('id', $event->id)->value('payload'))->toBe('{}');
});

it('cambiar la contraseña exige la actual y cierra las otras sesiones', function (): void {
    $id = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $elsewhere = session()->get('person');

    $this->school->call('PUT', '/me/password', ['current' => 'no', 'password' => 'una-nueva-clave'])->assertJsonValidationErrorFor('current');
    $this->school->call('PUT', '/me/password', ['current' => School::PASSWORD, 'password' => 'nueve-let'])->assertJsonValidationErrorFor('password');
    $this->travel(1)->seconds();
    $this->school->call('PUT', '/me/password', ['current' => School::PASSWORD, 'password' => 'una-nueva-clave'])->assertOk();
    $this->school->call('GET', '/session')->assertJsonPath('data.id', $id);

    session()->put('person', $elsewhere);
    $this->school->call('GET', '/session')->assertExactJson(['data' => null]);
});

it('una clave temporal lleva a elegir contraseña y solo sirve a su dueño', function (): void {
    $ana = $this->school->person(code: 'A-10');
    $this->school->person(code: 'B-20');
    School::db()->table('user_credentials')->where('tenant_id', $this->school->tenant)->update(['password_hash' => null]);
    School::db()->table('users')->where('id', $ana)->update(['status' => 'INVITED']);
    $key = app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(AccessTokens::class)->keys([$ana], AccessTokens::INVITATION)[$ana]);

    $this->school->signIn('B-20', $key)->assertUnprocessable();
    $this->school->call('POST', '/password', ['password' => 'mi-clave-nueva'])->assertStatus(410);
    // Escrita a mano: en minúsculas y con espacio
    $this->school->signIn('a-10', mb_strtolower(str_replace('-', ' ', $key)))->assertOk()->assertJsonPath('data.choose_password', true)->assertJsonPath('data.min_password', 8);
    $this->school->call('GET', '/session')->assertExactJson(['data' => null]);
    $this->school->call('POST', '/password', ['password' => 'mi-clave-nueva'])->assertOk();

    expect($this->school->status($ana))->toBe('ACTIVE')->and($this->school->audit($ana))->toBe(['person.activated', 'session.started']);
    $this->school->signIn('A-10', $key)->assertUnprocessable();
    $this->school->signIn('A-10', 'mi-clave-nueva')->assertOk();
});

it('quien pide demasiado se frena solo a sí mismo, no a su salón', function (): void {
    $this->school->person(email: 'eva@ejemplo.test');
    $this->school->person(email: 'beto@ejemplo.test');
    $this->school->signIn('eva@ejemplo.test')->assertOk();
    for ($i = 0; $i < 300; $i++) {
        $this->school->call('GET', '/session')->assertOk();
    }
    $this->school->call('GET', '/session')->assertStatus(429);

    // Desde la misma red, otra persona entra sin problema
    $this->flushSession();
    $this->school->signIn('beto@ejemplo.test')->assertOk();
    $this->school->call('GET', '/session')->assertOk();
});

it('una cuenta que no existe cuesta lo mismo que una que sí', function (): void {
    $decoy = (new ReflectionClassConstant(Passwords::class, 'DECOY'))->getValue();
    expect(Hash::needsRehash($decoy))->toBeFalse()->and(Hash::info($decoy)['algoName'])->toBe('argon2id');
});

it('el límite por cuenta no se evita escribiendo la misma cuenta de otra forma', function (): void {
    $this->school->person(email: 'ana@ejemplo.test');
    $this->school->person(code: 'EST-001');
    // PostgreSQL corta el texto en el carácter nulo: para la base sería la misma cuenta
    $this->school->signIn("ana@ejemplo.test\0a", 'incorrecta')->assertJsonValidationErrorFor('identifier');
    foreach (['est-001', 'EST-001', 'eſt-001', 'Eſt-001', 'esT-001', 'EsT-001'] as $code) {
        $this->school->signIn($code, 'incorrecta')->assertUnprocessable();
    }
    $this->school->signIn('eSt-001')->assertStatus(429);
});

it('no acepta una contraseña que cualquiera probaría primero', function (string $password): void {
    $this->school->person('STUDENT', 'ana.quispe@ejemplo.test', 'COD-2030');
    $this->school->signIn('ana.quispe@ejemplo.test')->assertOk();
    $this->school->call('PUT', '/me/password', ['current' => School::PASSWORD, 'password' => $password])->assertJsonValidationErrorFor('password');
})->with(['12345678', '87654321', '11111111', 'abcabcabc', 'Password', 'contraseña', 'cod-2030', 'ana.quispe', 'ANA.QUISPE@ejemplo.test', '20202020']);

it('un administrador vincula su teléfono la primera vez, y sin el código no ve nada', function (): void {
    $id = $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    School::asSystem(fn ($db) => $db->table('user_credentials')->where('user_id', $id)->update(['two_factor_secret_enc' => null]));
    $first = $this->school->signIn('admin@ejemplo.test')->assertOk()->assertJsonMissingPath('data.id')->json('data.setup');
    expect($first['qr'])->toContain('<svg');
    $this->school->call('GET', '/session')->assertExactJson(['data' => null]);
    $this->school->call('GET', '/people?role=STUDENT')->assertUnauthorized();
    $this->school->call('POST', '/session/code', ['code' => '12'])->assertJsonValidationErrorFor('code');
    $elsewhere = session()->all();

    $this->school->code($first['secret'])->assertOk()->assertJsonPath('data.id', $id);
    $this->school->call('GET', '/people?role=STUDENT')->assertOk();
    $stored = School::db()->table('user_credentials')->where('user_id', $id)->value('two_factor_secret_enc');
    expect($stored)->not->toContain($first['secret'])->and($this->school->audit($id))->toContain('person.phone_linked');

    // Quien había empezado a vincular el suyo en otro equipo ya no puede
    session()->flush();
    session()->put($elsewhere);
    $this->school->code($first['secret'])->assertConflict()->assertJsonPath('code', 'LOGIN_EXPIRED');

    // Después solo se pide el código, y cada uno sirve una vez
    $password = fn () => $this->school->call('POST', '/session', ['identifier' => 'admin@ejemplo.test', 'password' => School::PASSWORD])->assertExactJson(['data' => ['second_step' => true, 'setup' => null]]);
    $code = (new Google2FA)->getCurrentOtp($first['secret']);
    $password();
    $this->school->call('POST', '/session/code', ['code' => $code])->assertOk();
    $password();
    $this->school->call('POST', '/session/code', ['code' => $code])->assertJsonValidationErrorFor('code');
});

it('una sola cuenta de prueba administra sin el código; las demás lo siguen pidiendo', function (): void {
    $id = $this->school->person('COORDINATOR', 'prueba@ejemplo.test');
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    School::asSystem(fn ($db) => $db->table('user_credentials')->where('user_id', $id)->update(['two_factor_secret_enc' => null]));
    $enter = fn (string $email) => $this->school->call('POST', '/session', ['identifier' => $email, 'password' => School::PASSWORD]);

    config(['auth.without_phone' => $id]);
    $enter('admin@ejemplo.test')->assertOk()->assertJsonPath('data.second_step', true);
    $enter('prueba@ejemplo.test')->assertOk()->assertJsonPath('data.id', $id);
    $this->school->call('GET', '/people?role=STUDENT')->assertOk();

    // Al retirar la excepción, su sesión abierta deja de servir
    config(['auth.without_phone' => '']);
    $this->school->call('GET', '/people?role=STUDENT')->assertUnauthorized();
    $enter('prueba@ejemplo.test')->assertJsonPath('data.second_step', true);
});

it('el servidor puede dejar que todas las instituciones entren sin el código, y el equipo lo sigue usando', function (): void {
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $other = new School($this);
    $other->person('COORDINATOR', 'admin@ejemplo.test');
    config(['auth.without_phone' => 'todas']);
    foreach ([$this->school, $other] as $school) {
        $school->call('POST', '/session', ['identifier' => 'admin@ejemplo.test', 'password' => School::PASSWORD])->assertOk()->assertJsonPath('data.role', 'COORDINATOR');
        $school->call('GET', '/people?role=STUDENT')->assertOk();
        // La contraseña se sigue pidiendo
        $school->call('DELETE', '/session');
        $school->call('POST', '/session', ['identifier' => 'admin@ejemplo.test', 'password' => 'incorrecta'])->assertUnprocessable();
    }
    $team = platformAdmin();
    $this->postJson('http://admin.nexoskill.test/api/v1/platform/session', ['email' => $team->email, 'password' => 'incorrecta'])->assertUnprocessable();
    $this->getJson('http://admin.nexoskill.test/api/v1/platform/institutions')->assertUnauthorized();

    config(['auth.without_phone' => '']);
    $this->school->call('POST', '/session', ['identifier' => 'admin@ejemplo.test', 'password' => School::PASSWORD])->assertJsonPath('data.second_step', true);
});

it('el código del administrador se bloquea tras 5 fallos y vence a los 10 minutos', function (): void {
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $password = fn () => $this->school->call('POST', '/session', ['identifier' => 'admin@ejemplo.test', 'password' => School::PASSWORD])->assertOk();
    $password();
    foreach (range(1, 5) as $_) {
        $this->school->call('POST', '/session/code', ['code' => '000000'])->assertUnprocessable();
    }
    // Volver a escribir la contraseña no da más intentos
    $password();
    $this->school->code()->assertStatus(429);
    $this->travel(6)->minutes();
    $this->school->code()->assertOk();

    $password();
    $this->travel(11)->minutes();
    $this->school->code()->assertConflict();
});

it('el código empezado en una institución no abre otra', function (): void {
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->school->call('POST', '/session', ['identifier' => 'admin@ejemplo.test', 'password' => School::PASSWORD])->assertOk();
    (new School($this))->code()->assertConflict();
});

it('recuperar la contraseña por correo no evita el código, y a un docente no se le pide', function (): void {
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    foreach (['admin', 'docente'] as $who) {
        $this->school->call('POST', '/password/forgot', ['email' => "$who@ejemplo.test"])->assertStatus(202);
    }
    $choose = fn (string $who) => $this->school->call('POST', '/password', ['link' => School::linkSentTo("$who@ejemplo.test"), 'password' => 'otra-clave-larga'])->assertOk();
    $choose('admin')->assertExactJson(['data' => ['second_step' => true, 'setup' => null]]);
    $this->school->call('GET', '/session')->assertExactJson(['data' => null]);
    $this->school->code()->assertOk();
    $choose('docente')->assertJsonPath('data.role', 'TEACHER');
});
