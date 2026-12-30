<?php

declare(strict_types=1);

use App\Shared\Complaints\ComplaintLetter;
use App\Shared\Leads\LeadLetter;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

const TEAM = 'http://admin.nexoskill.test/api/v1/platform';

/** @param array<string, mixed> $changes */
function complaint(array $changes = []): array
{
    return ['kind' => 'CLAIM', 'name' => 'Sara Quispe', 'document' => '45678912', 'email' => 'sara-'.bin2hex(random_bytes(4)).'@ejemplo.test', 'phone' => '999 888 777', 'address' => 'Av. Los Olivos 123, Lima',
        'guardian' => '', 'service' => 'Curso de verano', 'amount' => '120.50', 'detail' => 'Pagué dos veces el mismo curso.', 'request' => 'Que me devuelvan el segundo pago.', ...$changes];
}

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'admin' => 'COORDINATOR', 'segunda' => 'COORDINATOR', 'luis' => 'STUDENT', 'eva' => 'STUDENT', 'rosa' => 'PARENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->ask = fn (string $subject = 'No abre el video'): string => $this->school->call('POST', '/support', ['subject' => $subject, 'topic' => 'COURSES', 'body' => 'Se queda en blanco.'])->assertCreated()->json('data.id');
    $this->notices = fn (string $who): array => School::db()->table('notifications')->where('tenant_id', $this->school->tenant)->where('user_id', $this->$who)->whereIn('template_code', ['SUPPORT', 'COMPLAINT'])->orderBy('created_at')->pluck('action_path')->all();
});

it('quien pregunta a su institución recibe respuesta y puede seguir la conversación', function (string $who): void {
    ($this->as)($who);
    $id = ($this->ask)();
    expect(($this->notices)('admin'))->toBe(["/soporte/$id"])->and(($this->notices)('segunda'))->toHaveCount(1)->and(($this->notices)($who))->toBe([]);
    // Insistir mientras espera no avisa otra vez
    $this->school->call('POST', "/support/$id", ['body' => '¿Alguna novedad?'])->assertOk()->assertJsonCount(2, 'data.messages');
    expect(($this->notices)('admin'))->toHaveCount(1);

    ($this->as)('admin');
    $this->school->call('GET', '/support/desk')->assertOk()->assertJsonPath('waiting', 1)->assertJsonPath('data.0.who', ucfirst($who).' Prueba')->assertJsonPath('data.0.id', $id);
    $this->school->call('PUT', "/support/desk/$id", ['priority' => 'HIGH'])->assertOk()->assertJsonPath('data.priority', 'HIGH');
    $this->school->call('POST', "/support/desk/$id", ['body' => 'Ya está arreglado.'])->assertOk()->assertJsonPath('data.status', 'WAITING')->assertJsonPath('data.messages.2.mine', true);
    expect(($this->notices)($who))->toBe(["/ayuda/$id"]);

    ($this->as)($who);
    $this->school->call('GET', '/support')->assertJsonPath('data.0.unread', true);
    $this->school->call('GET', "/support/$id")->assertOk()->assertJsonPath('data.messages.2.author', 'Admin Prueba')->assertJsonPath('data.messages.2.mine', false);
    $this->school->call('GET', '/support')->assertJsonPath('data.0.unread', false);
    $this->school->call('POST', "/support/$id/solved")->assertOk()->assertJsonPath('data.status', 'SOLVED');
    // Escribir en una resuelta la abre, y entonces sí avisa; ahora solo a quien la atiende
    $this->school->call('POST', "/support/$id", ['body' => 'Volvió a pasar.'])->assertJsonPath('data.status', 'OPEN');
    expect(($this->notices)('admin'))->toHaveCount(2)->and(($this->notices)('segunda'))->toHaveCount(1);
})->with(['luis', 'docente', 'rosa']);

it('una consulta solo la leen quien la hizo y la administración', function (): void {
    ($this->as)('luis');
    $id = ($this->ask)();
    foreach (['eva', 'docente', 'rosa'] as $other) {
        ($this->as)($other);
        $this->school->call('GET', "/support/$id")->assertNotFound();
        $this->school->call('POST', "/support/$id", ['body' => 'Hola'])->assertNotFound();
        $this->school->call('GET', '/support')->assertJsonCount(0, 'data');
        $this->school->call('GET', '/support/desk')->assertForbidden();
    }
    $another = new School($this);
    $another->asAdmin();
    $another->call('GET', "/support/desk/$id")->assertNotFound();
});

it('resolver sin responder queda en la auditoría, y sin el permiso no se atiende ni se avisa', function (): void {
    ($this->as)('luis');
    $id = ($this->ask)('Mi nota');
    ($this->as)('admin');
    $this->school->call('PUT', "/support/desk/$id", ['status' => 'SOLVED'])->assertOk()->assertJsonPath('data.status', 'SOLVED');
    $this->school->call('PUT', "/support/desk/$id", ['status' => 'SOLVED'])->assertOk();
    expect(collect($this->school->call('GET', '/audit')->json('data'))->pluck('what')->filter(fn (string $w): bool => $w === 'cerró la consulta «Mi nota»'))->toHaveCount(1);

    $role = $this->school->call('POST', '/roles', ['name' => 'Solo cursos', 'base_role' => 'COORDINATOR', 'permissions' => ['courses.edit']])->assertCreated()->json('created');
    $this->school->call('PUT', "/people/{$this->segunda}/role", ['role_id' => $role])->assertOk();
    $before = count(($this->notices)('segunda'));
    ($this->as)('luis');
    ($this->ask)('Otra');
    expect(($this->notices)('segunda'))->toHaveCount($before);
    ($this->as)('segunda');
    $this->school->call('GET', '/support/desk')->assertForbidden();
    $this->school->call('GET', '/complaints')->assertForbidden();
});

it('la administración le pregunta a NexoSkill, que no ve las consultas de adentro', function (): void {
    ($this->as)('luis');
    $private = ($this->ask)('Algo de mi salud');
    ($this->as)('admin');
    $id = ($this->ask)('Queremos más espacio');
    $this->school->call('GET', '/support/desk')->assertJsonPath('waiting', 1)->assertJsonPath('data.0.id', $private);
    $this->school->call('GET', "/support/desk/$id")->assertNotFound();

    $team = asTeam($this, platformAdmin());
    $list = $team->getJson(TEAM.'/support')->assertOk()->json('data');
    expect(collect($list)->pluck('id'))->toContain($id)->not->toContain($private);
    $team->getJson(TEAM."/support/$private")->assertNotFound();
    $team->getJson(TEAM."/support/$id")->assertOk()->assertJsonPath('data.who', 'Colegio de Prueba')->assertJsonPath('data.messages.0.author', 'Admin Prueba');
    $team->putJson(TEAM."/support/$id", ['priority' => 'LOW'])->assertOk()->assertJsonPath('data.priority', 'LOW');
    $team->postJson(TEAM."/support/$id", ['body' => 'Claro, ya lo ampliamos.'])->assertOk()->assertJsonPath('data.status', 'WAITING')->assertJsonPath('data.messages.1.mine', true);
    expect(($this->notices)('admin'))->toContain("/ayuda/$id")->and(School::db()->table('support_messages')->where('ticket_id', $private)->count())->toBe(0);

    Auth::forgetGuards();
    ($this->as)('admin');
    $this->school->call('GET', "/support/$id")->assertJsonPath('data.messages.1.author', 'Equipo de NexoSkill')->assertJsonPath('data.messages.1.mine', false);
});

it('cualquiera registra una reclamación, con su número, su plazo y un aviso a la administración', function (): void {
    $this->travelTo('2026-12-31 15:00:00');
    $this->school->call('POST', '/complaints', complaint())->assertCreated()->assertJsonPath('data.code', 'LR-2026-0001')->assertJsonPath('data.due_on', '2027-01-21');
    $this->school->call('POST', '/complaints', complaint(['kind' => 'GRIEVANCE', 'amount' => '']))->assertJsonPath('data.code', 'LR-2026-0002')->assertJsonPath('data.amount', null);
    // En Lima todavía es 31 de diciembre
    $this->travelTo('2027-01-01 03:00:00');
    $this->school->call('POST', '/complaints', complaint())->assertJsonPath('data.code', 'LR-2026-0003');
    $this->travelTo('2027-01-04 15:00:00');
    $this->school->call('POST', '/complaints', complaint())->assertJsonPath('data.code', 'LR-2027-0001');
    // Cada institución lleva su cuenta
    (new School($this))->call('POST', '/complaints', complaint())->assertJsonPath('data.code', 'LR-2027-0001');

    expect(($this->notices)('admin'))->toHaveCount(4)->and(($this->notices)('docente'))->toBe([]);
});

it('la hoja pide lo necesario y dice qué falta', function (): void {
    $this->school->call('POST', '/complaints', [])->assertUnprocessable()->assertJsonValidationErrors(['kind', 'name', 'document', 'email', 'address', 'service', 'detail', 'request']);
    $this->school->call('POST', '/complaints', complaint(['amount' => '-3', 'document' => '<b>', 'phone' => 'abc']))->assertJsonValidationErrors(['amount', 'document', 'phone']);
});

it('no sirve para llenarle el correo a otra persona', function (): void {
    foreach (range(1, 5) as $_) {
        $this->school->call('POST', '/complaints', complaint(['email' => 'victima@ejemplo.test']))->assertCreated();
    }
    $this->school->call('POST', '/complaints', complaint(['email' => ' Victima@ejemplo.test ']))->assertStatus(429);
});

it('la administración responde una vez, y nada de la hoja se cambia', function (): void {
    $sheet = $this->school->call('POST', '/complaints', complaint())->json('data');
    Mail::assertSent(ComplaintLetter::class, fn (ComplaintLetter $m): bool => $m->hasTo($sheet['email']) && $m->sheet['code'] === $sheet['code'] && $m->sheet['answer'] === null);
    foreach (['luis', 'docente', 'rosa'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/complaints')->assertForbidden();
    }
    ($this->as)('admin');
    $this->school->call('GET', '/complaints')->assertOk()->assertJsonPath('waiting', 1)->assertJsonPath('data.0.document', '45678912');
    $this->school->call('POST', "/complaints/{$sheet['id']}/answer", ['answer' => 'No'])->assertJsonValidationErrors('answer');
    $this->school->call('POST', "/complaints/{$sheet['id']}/answer", ['answer' => 'Hoy devolvimos el segundo pago.'])->assertOk()->assertJsonPath('data.answer', 'Hoy devolvimos el segundo pago.');
    $this->school->call('POST', "/complaints/{$sheet['id']}/answer", ['answer' => 'Me arrepentí de la respuesta.'])->assertStatus(409);
    $this->school->call('GET', '/complaints')->assertJsonPath('waiting', 0)->assertJsonCount(0, 'data');
    $this->school->call('GET', '/complaints?answered=1')->assertJsonCount(1, 'data');
    expect($this->school->call('GET', '/audit')->json('data.0.what'))->toBe("respondió la reclamación {$sheet['code']}");
    Mail::assertSent(ComplaintLetter::class, fn (ComplaintLetter $m): bool => $m->sheet['answer'] === 'Hoy devolvimos el segundo pago.');

    // Ni siquiera con permiso de servidor, y el equipo de NexoSkill no la ve
    app(TenantContext::class)->setTenant($this->school->tenant);
    app(TenantContext::class)->elevate(function () use ($sheet): void {
        expect(fn () => DB::transaction(fn () => DB::table('complaints')->where('id', $sheet['id'])->update(['answer' => 'Otra'])))->toThrow(QueryException::class, 'no se cambia')
            ->and(fn () => DB::transaction(fn () => DB::table('complaints')->where('id', $sheet['id'])->update(['detail' => 'Otra'])))->toThrow(QueryException::class)
            ->and(fn () => DB::transaction(fn () => DB::table('complaints')->where('id', $sheet['id'])->delete()))->toThrow(QueryException::class);
    });
    expect(School::db()->table('complaints')->where('id', $sheet['id'])->exists())->toBeFalse();
});

it('NexoSkill tiene su propio libro, aparte del de las instituciones', function (): void {
    $own = $this->school->call('POST', '/complaints', complaint())->json('data.id');
    $sheet = $this->postJson('http://nexoskill.test/api/v1/landing/complaints', complaint(['name' => 'Nido Arcoíris']))->assertCreated()->json('data');
    expect($sheet['code'])->toStartWith('LR-');
    Mail::assertQueued(ComplaintLetter::class, fn (ComplaintLetter $m): bool => $m->owner === 'NexoSkill');

    $this->getJson(TEAM.'/complaints')->assertUnauthorized();
    $team = asTeam($this, platformAdmin());
    $ids = collect($team->getJson(TEAM.'/complaints')->assertOk()->json('data'))->pluck('id');
    expect($ids)->toContain($sheet['id'])->not->toContain($own);
    $team->postJson(TEAM."/complaints/$own/answer", ['answer' => 'Respuesta que no toca.'])->assertNotFound();
    $team->postJson(TEAM."/complaints/{$sheet['id']}/answer", ['answer' => 'Ya lo corregimos, gracias.'])->assertOk();
    $team->postJson(TEAM."/complaints/{$sheet['id']}/answer", ['answer' => 'Ya lo corregimos, gracias.'])->assertStatus(409);

    expect(fn () => DB::connection('pgsql')->table('platform_complaints')->count())->toThrow(QueryException::class);
});

it('el correo se lee bien', function (): void {
    $sheet = [...complaint(), 'code' => 'LR-2026-0001', 'due_on' => '2027-01-21', 'answer' => null];
    $letter = new ComplaintLetter($sheet, 'Colegio de Prueba', '#0b6f5a');
    $letter->assertHasSubject('Recibimos tu reclamación LR-2026-0001');
    $letter->assertSeeInHtml('21 de enero de 2027');
    $letter->assertSeeInText('Reclamo por: Curso de verano (S/ 120.50)');
    // Con la cara de la institución, como los demás correos
    $letter->assertSeeInHtml('#0b6f5a');
    (new ComplaintLetter($sheet, 'Colegio', '#0b6f5a', logo: 'https://colegio.test/logo.png'))->assertSeeInHtml('https://colegio.test/logo.png');
    (new LeadLetter('Hola', 'Empiezan pronto.', 'Colegio', 'Rosa', null, '#0b6f5a', 'https://colegio.test/logo.png'))->assertSeeInHtml('https://colegio.test/logo.png')->assertSeeInHtml('Empiezan pronto.');
    (new ComplaintLetter([...$sheet, 'answer' => '<b>Listo</b>'], 'Colegio', '#0b6f5a'))->assertSeeInHtml('&lt;b&gt;Listo&lt;/b&gt;', false);
});
