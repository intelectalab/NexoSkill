<?php

declare(strict_types=1);

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

const VISIT = 'http://admin.nexoskill.test/api/v1/platform/support';

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    $this->admin = $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->school->person('STUDENT', 'luis@ejemplo.test');
    $this->team = platformAdmin();
    $this->as = function (string $who): void {
        Auth::forgetGuards();
        $this->school->call('DELETE', '/session');
        $this->school->signIn("$who@ejemplo.test")->assertOk();
    };
    ($this->as)('admin');
    $area = DB::connection('pgsql_platform')->table('platform_support_areas')->where('name', 'Técnica')->value('id');
    $this->ticket = $this->school->call('POST', '/support', ['subject' => 'No veo mis cursos', 'area_id' => $area, 'body' => 'No aparecen.'])->assertCreated()->json('data.id');
    $this->path = VISIT."/{$this->ticket}/visit";
    $this->ask = fn () => asTeam($this, $this->team)->postJson($this->path, ['reason' => 'Revisar qué falta en tus cursos'])->assertOk()->assertJsonPath('data.state', 'WAITING');
    $this->allow = function (): void {
        ($this->ask)();
        ($this->as)('admin');
        $this->school->call('POST', "/support/{$this->ticket}/visit", ['accept' => true])->assertOk()->assertJsonPath('data.visit.state', 'OPEN');
    };
    /** Soporte abre el aula y queda mirando. */
    $this->enter = function (): string {
        $url = asTeam($this, $this->team)->postJson("{$this->path}/open")->assertOk()->json('data.url');
        Auth::forgetGuards();
        $this->school->call('DELETE', '/session');
        $door = Str::after($url, '/ver-aula#');
        $this->school->call('POST', '/session/visit', ['link' => $door])->assertOk()->assertJsonPath('data.role', 'COORDINATOR');

        return $door;
    };
});

it('no entra sin que la institución acepte', function (): void {
    asTeam($this, $this->team)->postJson($this->path, ['reason' => ' '])->assertJsonValidationErrors('reason');
    ($this->ask)();
    asTeam($this, $this->team)->postJson($this->path, ['reason' => 'Otra vez'])->assertConflict();
    asTeam($this, $this->team)->postJson("{$this->path}/open")->assertConflict();
    ($this->as)('admin');
    $seen = $this->school->call('GET', "/support/{$this->ticket}")->assertOk()->assertJsonPath('data.visit.state', 'WAITING')->assertJsonPath('data.visit.reason', 'Revisar qué falta en tus cursos')->json('data');
    expect($seen['messages'])->toHaveCount(2)->and($seen['messages'][1]['body'])->toContain('60 minutos');
    $this->school->call('POST', "/support/{$this->ticket}/visit", ['accept' => false])->assertOk()->assertJsonPath('data.visit.state', 'REFUSED');
    $this->school->call('POST', "/support/{$this->ticket}/visit", ['accept' => true])->assertConflict();
    asTeam($this, $this->team)->postJson("{$this->path}/open")->assertConflict();
});

it('con permiso mira cómo está armada el aula, y no ve a nadie ni cambia nada', function (): void {
    $made = $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->assertCreated()->json('data.id');
    $teacher = $this->school->person('TEACHER', 'dora@ejemplo.test');
    School::asSystem(fn ($db) => $db->table('users')->where('id', $teacher)->update(['first_name' => 'Dora']));
    School::db()->table('course_teachers')->insert(['tenant_id' => $this->school->tenant, 'course_id' => $made, 'user_id' => $teacher]);
    ($this->allow)();
    $door = ($this->enter)();
    $this->school->call('GET', '/session')->assertOk()->assertJsonPath('data.email', null)->assertJsonPath('data.first_name', $this->team->full_name);
    expect($this->school->call('GET', '/session')->json('data.visit.until'))->toBeString();
    foreach (['/courses', '/institution/details', '/institution/plan', '/certificate-templates', '/roles', '/automatic-mails', '/campuses', '/grade-scales', '/paths', '/institution/web', '/institution/welcome', '/reminders'] as $open) {
        $this->school->call('GET', $open)->assertOk();
    }
    $course = $this->school->call('GET', '/courses')->json('data.0.id');
    expect($this->school->call('GET', "/courses/$course")->assertOk()->content().$this->school->call('GET', '/courses')->content())->toContain('Dora')->not->toContain('@ejemplo.test');
    foreach (["/courses/$course/grades", "/courses/$course/participants", '/people', '/panel', '/audit', '/messages', '/follow-up', '/issued-certificates', '/support/desk', "/support/{$this->ticket}", '/bank', '/sales', '/sales/offers', '/files/'.Str::uuid(), '/institution/welcome/photo'] as $closed) {
        $this->school->call('GET', $closed)->assertForbidden();
    }
    $this->school->call('POST', '/courses', ['title' => 'Nuevo'])->assertForbidden()->assertJsonPath('message', 'Estás mirando para ayudar: aquí no puedes cambiar nada.');
    $this->school->call('PUT', '/me/password', ['current' => School::PASSWORD, 'password' => 'otra-clave-larga-99'])->assertForbidden();
    $this->school->call('POST', "/support/{$this->ticket}/visit", ['accept' => true])->assertForbidden();
    // El paso sirve una vez
    $this->school->call('POST', '/session/visit', ['link' => $door])->assertGone();

    // Lo que abrió queda en la auditoría de la institución, una vez cada pantalla
    ($this->as)('admin');
    $said = collect($this->school->call('GET', '/audit?group=institution')->assertOk()->json('data'))->map(fn (array $e): string => "{$e['who']} {$e['what']}");
    expect($said->filter(fn (string $s): bool => $s === 'Equipo de NexoSkill vio los cursos'))->toHaveCount(1)
        ->and($said->contains(fn (string $s): bool => str_contains($s, 'durante 60 minutos')))->toBeTrue();
});

it('se corta apenas la institución quiere, y también si quien mira deja de atender', function (): void {
    ($this->allow)();
    ($this->enter)();
    $this->school->call('GET', '/courses')->assertOk();
    $close = fn () => DB::connection('pgsql_platform')->table('support_visits')->where('ticket_id', $this->ticket)->update(['closed_at' => now()]);
    $close();
    $this->school->call('GET', '/courses')->assertUnauthorized();

    ($this->allow)();
    ($this->as)('admin');
    $this->school->call('DELETE', "/support/{$this->ticket}/visit")->assertOk()->assertJsonPath('data.visit.state', 'CLOSED');
    asTeam($this, $this->team)->postJson("{$this->path}/open")->assertConflict();

    platformAdmin();
    ($this->allow)();
    ($this->enter)();
    DB::connection('pgsql_platform')->table('platform_admins')->where('id', $this->team->id)->update(['status' => 'SUSPENDED']);
    $this->school->call('GET', '/courses')->assertUnauthorized();
});

it('pasados los 60 minutos no se entra ni se alarga', function (): void {
    ($this->allow)();
    $visit = School::db()->table('support_visits')->where('ticket_id', $this->ticket)->value('id');
    $context = app(TenantContext::class);
    $context->setTenant($this->school->tenant);
    $context->setActor($this->admin, 'COORDINATOR');
    expect(fn () => DB::transaction(fn () => DB::table('support_visits')->where('id', $visit)->update(['ends_at' => now()->addDay()])))->toThrow(QueryException::class)
        ->and(fn () => DB::connection('pgsql_platform')->transaction(fn () => DB::connection('pgsql_platform')->table('support_visits')->where('id', $visit)->update(['allowed' => true])))->toThrow(QueryException::class);
    $this->school->call('DELETE', "/support/{$this->ticket}/visit")->assertOk();
    // Aceptada hace 61 minutos: el reloj de la base es el que manda
    $this->travel(-61)->minutes();
    ($this->allow)();
    $this->travelBack();
    asTeam($this, $this->team)->postJson("{$this->path}/open")->assertConflict();
    expect(DB::scalar('select app.support_visit_until(id) from support_visits where ends_at < now() limit 1'))->toBeNull();
    asTeam($this, $this->team)->getJson($this->path)->assertOk()->assertJsonPath('data.state', 'ENDED');
});

it('solo entra quien lo pidió, y solo responde quien preguntó', function (): void {
    ($this->allow)();
    $other = platformAdmin();
    expect($other)->toBeInstanceOf(PlatformAdmin::class);
    asTeam($this, $other)->postJson("{$this->path}/open")->assertNotFound();
    asTeam($this, $other)->getJson($this->path)->assertOk()->assertJsonPath('data.mine', false);
    ($this->as)('luis');
    $this->school->call('POST', "/support/{$this->ticket}/visit", ['accept' => true])->assertNotFound();
    $this->school->call('DELETE', "/support/{$this->ticket}/visit")->assertNotFound();
});
