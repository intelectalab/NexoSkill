<?php

declare(strict_types=1);

use App\Modules\Platform\Application\TeamLetter;
use App\Modules\Platform\Application\WatchTeamTickets;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\TeamStore;
use App\Modules\Support\Application\WatchTickets;
use App\Shared\Desk\WorkingClock;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Routing\Route as RouteInfo;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Tests\Support\School;

const DESK = 'http://admin.nexoskill.test/api/v1/platform';

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'segunda' => 'COORDINATOR', 'luis' => 'STUDENT', 'eva' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    $this->as = function (string $who): void {
        Auth::forgetGuards();
        $this->school->call('DELETE', '/session');
        $this->school->signIn("$who@ejemplo.test")->assertOk();
    };
    $this->ask = fn (array $more = []): string => $this->school->call('POST', '/support', ['subject' => 'No abre el video', 'topic' => 'COURSES', 'body' => 'Se queda en blanco.', ...$more])->assertCreated()->json('data.id');
    $this->notices = fn (string $who): array => School::db()->table('notifications')->where('tenant_id', $this->school->tenant)->where('user_id', $this->$who)->where('template_code', 'SUPPORT')->orderBy('created_at')->pluck('payload')->map(fn (string $p): string => json_decode($p, true)['title'])->all();
    $this->watch = fn () => app()->call([new WatchTickets, 'handle']);
    $this->area = fn (string $name): string => DB::connection('pgsql_platform')->table('platform_support_areas')->where('name', $name)->value('id');
});

it('el tema decide el área, el plazo corre en horas hábiles y se detiene al responder', function (): void {
    $this->travelTo('2026-12-18 22:00:00'); // viernes, 5 de la tarde en Lima
    ($this->as)('luis');
    $id = ($this->ask)(['impact' => 'BLOCKED']);
    $this->school->call('GET', "/support/$id")->assertJsonPath('data.answer_hours', 4)->assertJsonPath('data.area', 'Capacitación')->assertJsonPath('data.code', 'TK-0001');
    ($this->as)('admin');
    $ticket = $this->school->call('GET', "/support/desk/$id")->assertOk()->assertJsonPath('data.priority', 'HIGH')->json('data');
    // Una hora el viernes y tres el lunes
    expect(Carbon::parse($ticket['due_at'])->toDateTimeString())->toBe('2026-12-21 16:00:00');
    $this->travelTo('2026-12-21 14:00:00');
    $this->school->call('POST', "/support/desk/$id", ['body' => '¿Qué navegador usas?'])->assertJsonPath('data.status', 'WAITING')->assertJsonPath('data.due_at', null)->assertJsonPath('data.assignee_id', $this->admin);
    $this->travelTo('2026-12-22 14:00:00');
    ($this->as)('luis');
    $this->school->call('POST', "/support/$id", ['body' => 'Chrome'])->assertJsonPath('data.status', 'IN_PROGRESS');
    ($this->as)('admin');
    // Quedaban dos horas
    expect(Carbon::parse($this->school->call('GET', "/support/desk/$id")->json('data.due_at'))->toDateTimeString())->toBe('2026-12-22 16:00:00');
});

it('la nota interna no la ve quien preguntó, ni con una consulta directa', function (): void {
    ($this->as)('luis');
    $id = ($this->ask)();
    ($this->as)('admin');
    $this->school->call('POST', "/support/desk/$id", ['body' => 'Creo que miente.', 'internal' => true, 'tell' => [$this->segunda]])->assertOk()->assertJsonPath('data.messages.1.internal', true)->assertJsonPath('data.status', 'OPEN');
    $this->school->call('POST', "/support/desk/$id", ['body' => 'x', 'internal' => true, 'tell' => [$this->luis]])->assertJsonValidationErrors('tell');
    expect(($this->notices)('segunda'))->toContain('Te mencionaron en el ticket TK-0001')->and(($this->notices)('luis'))->toBe([]);
    ($this->as)('luis');
    expect($this->school->call('GET', "/support/$id")->assertJsonCount(1, 'data.messages')->content())->not->toContain('miente');
    $this->school->call('GET', "/support/desk/$id")->assertForbidden();
    $context = app(TenantContext::class);
    $context->setTenant($this->school->tenant);
    $context->setActor($this->luis, 'STUDENT');
    expect(DB::table('support_messages')->where('ticket_id', $id)->count())->toBe(1)->and(DB::table('support_ticket_events')->where('ticket_id', $id)->count())->toBe(0);
});

it('se asigna, se cambia de área y todo queda en el historial', function (): void {
    ($this->as)('luis');
    $id = ($this->ask)();
    ($this->as)('admin');
    $areas = collect($this->school->call('GET', '/support/desk/setup')->assertOk()->json('data.areas'))->pluck('id', 'name');
    $this->school->call('PUT', "/support/desk/$id", ['area_id' => $areas['Pagos'], 'priority' => 'URGENT', 'assignee_id' => $this->segunda, 'tags' => ['video', 'celular']])->assertOk()
        ->assertJsonPath('data.area', 'Pagos')->assertJsonPath('data.assignee', 'Segunda Prueba')->assertJsonPath('data.tags', ['video', 'celular']);
    expect(collect($this->school->call('GET', "/support/desk/$id")->json('data.events'))->pluck('what')->sort()->values()->all())->toBe(['AREA', 'PERSON', 'PRIORITY', 'TAGS'])
        ->and(($this->notices)('segunda'))->toContain('Te asignaron el ticket TK-0001');
    $this->school->call('PUT', "/support/desk/$id", ['assignee_id' => $this->luis])->assertJsonValidationErrors('assignee_id');
    foreach (['UNASSIGNED' => 0, 'MINE' => 0, 'ALL' => 1] as $tray => $count) {
        $this->school->call('GET', "/support/desk?tray=$tray")->assertOk()->assertJsonCount($count, 'data');
    }
    foreach (['tag=video' => 1, 'tag=otra' => 0, 'q=blanco' => 1, 'q=TK-0001' => 1, 'q=Luis' => 1, 'q=nada' => 0, "assignee={$this->segunda}" => 1, 'priority=LOW' => 0, "area={$areas['Pagos']}" => 1] as $query => $count) {
        $this->school->call('GET', "/support/desk?$query")->assertOk()->assertJsonCount($count, 'data');
    }
});

it('en un feriado el plazo no corre, y cada lado tiene los suyos', function (): void {
    ($this->as)('admin');
    $this->travelTo('2027-07-27 22:00:00');   // martes, 17:00 en Lima
    $set = fn (array $days) => $this->school->call('PUT', '/support/desk/setup/holidays', ['holidays' => $days]);
    $set([['day' => '2027-07-28', 'name' => 'Fiestas Patrias'], ['day' => '2027-07-28', 'name' => 'Otra vez']])->assertUnprocessable();
    $set([['day' => '2020-07-28', 'name' => 'Vieja']])->assertUnprocessable();
    $set([['day' => '2027-07-29', 'name' => 'Fiestas Patrias'], ['day' => '2027-07-28', 'name' => ' Fiestas  Patrias ']])->assertOk()->assertJsonPath('data.holidays', [['day' => '2027-07-28', 'name' => 'Fiestas Patrias'], ['day' => '2027-07-29', 'name' => 'Fiestas Patrias']]);
    $clock = new WorkingClock([1, 2, 3, 4, 5], '08:00', '18:00', 'America/Lima', ['2027-07-28' => 'x', '2027-07-29' => 'x']);
    // Queda una hora del martes; miércoles y jueves son feriados: lo demás es del viernes
    expect($clock->add(now(), 180)->setTimezone('America/Lima')->format('D H:i'))->toBe('Fri 10:00')
        ->and($clock->between(now(), now()->addDays(3)))->toBe(600);

    ($this->as)('luis');
    $id = ($this->ask)(['impact' => 'BLOCKED']);
    ($this->as)('admin');
    $due = $this->school->call('GET', "/support/desk/$id")->assertOk()->json('data.due_at');
    expect($due)->not->toBeNull()->and(Carbon::parse($due)->setTimezone('America/Lima')->format('D H:i'))->toBe('Fri 11:00');
});

it('la ayuda la escribe el equipo y cada quien lee la suya', function (): void {
    $before = School::db()->table('platform_help')->pluck('id')->all();
    $team = asTeam($this, platformAdmin());
    $ask = ['title' => '¿Cómo descargo mi avance?', 'body' => 'En «Avance».', 'position' => 9, 'is_published' => true, 'roles' => ['STUDENT', 'PARENT']];
    $team->postJson(DESK.'/help', [...$ask, 'roles' => []])->assertJsonValidationErrorFor('roles');
    $list = $team->postJson(DESK.'/help', $ask)->assertOk()->json('data');
    $id = collect($list)->firstWhere('title', $ask['title'])['id'];
    $seen = function (string $who) use ($ask): bool {
        ($this->as)($who);

        return collect($this->school->call('GET', '/support/help')->assertOk()->json('data'))->contains('title', $ask['title']);
    };
    expect($seen('luis'))->toBeTrue()->and($seen('admin'))->toBeFalse();
    $team = asTeam($this, platformAdmin());
    $team->putJson(DESK."/help/$id", [...$ask, 'is_published' => false])->assertOk();
    expect($seen('luis'))->toBeFalse();
    asTeam($this, platformAdmin())->deleteJson(DESK."/help/$id")->assertOk();
    expect(School::db()->table('platform_help')->pluck('id')->all())->toEqualCanonicalizing($before)->and($before)->not->toBe([]);
});

it('el reparto automático elige a quien tiene menos, y no a quien está de vacaciones', function (): void {
    ($this->as)('admin');
    $area = collect($this->school->call('GET', '/support/desk/setup')->json('data.areas'))->firstWhere('name', 'Capacitación');
    $save = [...$area, 'share' => 'LEAST', 'people' => [$this->admin, $this->segunda], 'lead_id' => $this->segunda];
    $this->school->call('PUT', "/support/desk/setup/areas/{$area['id']}", $save)->assertOk();
    $this->school->call('PUT', "/support/desk/setup/areas/{$area['id']}", [...$save, 'closes' => '07:00', 'lead_id' => $this->luis])->assertJsonValidationErrors(['closes', 'lead_id']);
    ($this->as)('luis');
    $ids = [($this->ask)(), ($this->ask)()];
    ($this->as)('admin');
    $got = array_map(fn (string $id): string => $this->school->call('GET', "/support/desk/$id")->json('data.assignee_id'), $ids);
    expect($got)->toEqualCanonicalizing([$this->admin, $this->segunda]);
    $this->school->call('PUT', "/support/desk/setup/people/{$this->admin}", ['away_until' => now()->addWeek()->toDateString()])->assertOk();
    ($this->as)('luis');
    $new = [($this->ask)(), ($this->ask)()];
    ($this->as)('admin');
    expect(array_map(fn (string $id): string => $this->school->call('GET', "/support/desk/$id")->json('data.assignee_id'), $new))->toBe([$this->segunda, $this->segunda]);
});

it('avisa antes de vencer y al vencer, una vez cada uno, y cierra lo resuelto hace una semana', function (): void {
    $this->travelTo('2026-12-21 14:00:00'); // lunes, 9 de la mañana en Lima
    ($this->as)('luis');
    $id = ($this->ask)(['impact' => 'BLOCKED']);
    ($this->as)('admin');
    $this->school->call('PUT', "/support/desk/$id", ['assignee_id' => $this->admin])->assertOk();
    $about = fn (string $words): int => count(array_filter(($this->notices)('admin'), fn (string $t): bool => str_contains($t, $words)));
    ($this->watch)();
    expect($about('vencer'))->toBe(0);
    $this->travelTo('2026-12-21 17:10:00');
    ($this->watch)();
    ($this->watch)();
    expect($about('por vencer'))->toBe(1);
    $this->travelTo('2026-12-21 18:01:00');
    ($this->watch)();
    ($this->watch)();
    expect($about('Se venció'))->toBe(1)->and(($this->notices)('segunda'))->toHaveCount(1);
    $this->travelTo('2026-12-21 23:00:00');
    ($this->watch)();
    expect($about('sigue vencido'))->toBe(1)->and(($this->notices)('segunda'))->toHaveCount(2);

    ($this->as)('admin');
    $this->school->call('POST', "/support/desk/$id", ['body' => 'Listo.', 'solve' => true])->assertJsonPath('data.status', 'SOLVED');
    $this->school->call('GET', '/support/desk/report?from=2026-12-01&to=2026-12-31')->assertOk()->assertJsonPath('data.late', 1)->assertJsonPath('data.solved', 1)->assertJsonPath('data.first', 540);
    $this->travelTo('2026-12-29 14:00:00');
    ($this->watch)();
    ($this->as)('luis');
    $this->school->call('POST', "/support/$id", ['body' => 'Otra vez'])->assertStatus(409);
    $this->school->call('GET', "/support/$id")->assertJsonPath('data.status', 'CLOSED')->assertJsonPath('data.can_write', false);
});

it('se califica al resolver, se oculta una contraseña y se unen dos de la misma persona', function (): void {
    ($this->as)('luis');
    $id = ($this->ask)(['body' => 'Mi contraseña es: Gato1234']);
    $this->school->call('POST', "/support/$id/rating", ['rating' => 5])->assertStatus(409);
    $second = ($this->ask)(['subject' => 'Lo mismo']);
    ($this->as)('eva');
    $other = ($this->ask)();
    ($this->as)('admin');
    expect($this->school->call('GET', "/support/desk/$id")->assertJsonCount(1, 'data.others')->content())->not->toContain('Gato1234');
    $this->school->call('POST', "/support/desk/$second/merge", ['into' => $other])->assertJsonValidationErrors('into');
    $this->school->call('POST', "/support/desk/$second/merge", ['into' => $id])->assertOk()->assertJsonCount(2, 'data.messages');
    $this->school->call('POST', "/support/desk/$id", ['body' => 'Listo.', 'solve' => true])->assertOk();
    ($this->as)('luis');
    $this->school->call('GET', '/support')->assertJsonCount(1, 'data');
    $this->school->call('GET', "/support/$second")->assertJsonPath('data.id', $id)->assertJsonCount(3, 'data.messages');
    $this->school->call('POST', "/support/$id/rating", ['rating' => 4, 'rating_note' => 'Rápido'])->assertOk()->assertJsonPath('data.rating', 4);
    ($this->as)('admin');
    $this->school->call('GET', "/support/desk/$id")->assertJsonPath('data.rating_note', 'Rápido');
});

it('la administración anota uno por teléfono y eleva otro a NexoSkill', function (): void {
    ($this->as)('admin');
    $area = $this->school->call('GET', '/support/desk/setup')->json('data.areas.0.id');
    $new = ['person' => $this->luis, 'subject' => 'Llamó por su clave', 'area_id' => $area, 'impact' => 'PARTIAL', 'body' => 'No puede entrar.'];
    $this->school->call('POST', '/support/desk', [...$new, 'person' => (string) Str::uuid()])->assertJsonValidationErrors('person');
    $id = $this->school->call('POST', '/support/desk', $new)->assertCreated()->assertJsonPath('data.who', 'Luis Prueba')->assertJsonPath('data.assignee_id', $this->admin)->json('data.id');
    $choices = $this->school->call('GET', '/support/choices')->assertOk()->json('data.areas');
    expect(array_column($choices, 'name'))->toBe(['Técnica', 'Pagos', 'Capacitación', 'Ventas']);
    $raised = $this->school->call('POST', '/support', ['subject' => 'Un alumno no entra', 'area_id' => $choices[0]['id'], 'body' => 'Revísenlo.', 'raised_from' => $id])->assertCreated()->assertJsonPath('data.area', 'Técnica')->json('data.id');
    $this->school->call('GET', "/support/desk/$id")->assertJsonFragment(['what' => 'RAISED']);
    ($this->as)('luis');
    $this->school->call('GET', "/support/$id")->assertOk()->assertJsonPath('data.messages.0.author', 'Admin Prueba');
    expect(asTeam($this, platformAdmin())->getJson(DESK."/support/$raised")->assertOk()->content())->not->toContain('Llamó por su clave');
});

it('del equipo, cada uno ve los tickets de sus áreas y los que le asignaron', function (): void {
    ($this->as)('admin');
    $pay = ($this->ask)(['area_id' => ($this->area)('Pagos')]);
    $tech = ($this->ask)(['area_id' => ($this->area)('Técnica')]);
    $ana = platformAdmin(role: 'Cobros');
    DB::connection('pgsql_platform')->table('platform_support_area_people')->insert(['area_id' => ($this->area)('Pagos'), 'person_id' => $ana->id]);
    $team = asTeam($this, $ana);
    $seen = collect($team->getJson(DESK.'/support')->assertOk()->json('data'))->pluck('id');
    expect($seen)->toContain($pay)->not->toContain($tech);
    $team->getJson(DESK."/support/$tech")->assertNotFound();
    $team->postJson(DESK."/support/$tech", ['body' => 'Hola'])->assertNotFound();
    $team->putJson(DESK."/support/$tech", ['priority' => 'LOW'])->assertNotFound();
    $team->postJson(DESK."/support/$pay/merge", ['into' => $tech])->assertNotFound();
    $team->getJson(DESK.'/support/report?from=2026-01-01&to=2026-12-31')->assertForbidden();
    $team->postJson(DESK.'/support/setup/replies', ['title' => 'x', 'body' => 'y'])->assertForbidden();
    // Pasarlo a otra área: deja de verlo; asignado a él, lo ve
    $team->putJson(DESK."/support/$pay", ['area_id' => ($this->area)('Técnica'), 'note' => 'Es del sistema'])->assertNotFound();
    asTeam($this, platformAdmin())->putJson(DESK."/support/$tech", ['assignee_id' => $ana->id])->assertOk()->assertJsonPath('data.assignee', 'Equipo');
    Mail::assertQueued(TeamLetter::class, fn (TeamLetter $m): bool => $m->hasTo($ana->email) && $m->path === "/soporte/$tech");
    asTeam($this, $ana)->getJson(DESK."/support/$tech")->assertOk();
    asTeam($this, $ana)->getJson(DESK."/support/$pay")->assertNotFound();
});

it('un ticket nuevo llega por correo a quien lo atiende del equipo', function (): void {
    $ana = platformAdmin(role: 'Soporte');
    DB::connection('pgsql_platform')->table('platform_support_area_people')->insert(['area_id' => ($this->area)('Técnica'), 'person_id' => $ana->id, 'leads' => true]);
    DB::connection('pgsql_platform')->table('platform_support_areas')->where('name', 'Técnica')->update(['share' => 'LEAST']);
    $this->travelTo('2026-12-21 14:00:00');
    ($this->as)('admin');
    $id = ($this->ask)(['area_id' => ($this->area)('Técnica'), 'impact' => 'BLOCKED']);
    Mail::assertQueued(TeamLetter::class, fn (TeamLetter $m): bool => $m->hasTo($ana->email) && str_starts_with($m->title, 'Llegó un ticket: TK-'));
    $this->travelTo('2026-12-21 18:05:00');
    app()->call([new WatchTeamTickets, 'handle']);
    Mail::assertQueued(TeamLetter::class, fn (TeamLetter $m): bool => $m->hasTo($ana->email) && str_starts_with($m->title, 'Se venció un ticket') && $m->path === "/soporte/$id");
    (new TeamLetter('Título', 'Cuerpo <b>', '/soporte/1', 'Abrir'))->assertSeeInHtml('Cuerpo &lt;b&gt;', false);
});

it('toda dirección del equipo pide un permiso, y cada rol entra solo a lo suyo', function (): void {
    $routes = collect(Route::getRoutes()->getRoutes())->filter(fn (RouteInfo $r): bool => str_starts_with($r->uri(), 'api/v1/platform/') && ! str_contains($r->uri(), '/session') && ! str_ends_with($r->uri(), 'team/accept')
        // El Panel es la entrada de todos: abajo se comprueba que cada bloque pide su permiso
        && $r->uri() !== 'api/v1/platform/dashboard');
    expect($routes->count())->toBeGreaterThan(40);
    foreach ($routes as $route) {
        expect(collect($route->gatherMiddleware())->contains(fn (mixed $m): bool => is_string($m) && str_contains($m, 'EnsureTeamMay:')))->toBeTrue($route->uri());
    }
    $can = ['Soporte' => ['support', 'institutions'], 'Ventas' => ['leads', 'support'], 'Contenido' => ['posts']];
    foreach ($can as $role => $allowed) {
        $team = asTeam($this, platformAdmin(role: $role));
        foreach (['support', 'institutions', 'leads', 'posts', 'complaints', 'team'] as $page) {
            $team->getJson(DESK."/$page")->assertStatus(in_array($page, $allowed, true) ? 200 : 403);
        }
    }
    asTeam($this, platformAdmin(role: 'Soporte'))->postJson(DESK.'/institutions', [])->assertForbidden();
    $panel = asTeam($this, platformAdmin(role: 'Contenido'))->getJson(DESK.'/dashboard?days=30')->assertOk()->json('data');
    expect(array_filter($panel, fn (mixed $block): bool => $block !== null))->toBe([]);
});

it('se invita por correo, la persona elige su contraseña una sola vez y suspenderla la saca', function (): void {
    $owner = platformAdmin();
    $email = 'nueva-'.Str::lower(Str::random(6)).'@nexoskill.test';
    $roles = collect(asTeam($this, $owner)->getJson(DESK.'/team')->assertOk()->json('data.roles'))->pluck('id', 'name');
    $new = ['name' => 'Nora Paz', 'email' => $email, 'role_ids' => [$roles['Soporte']]];
    asTeam($this, $owner)->postJson(DESK.'/team', [...$new, 'role_ids' => []])->assertJsonValidationErrors('role_ids');
    $people = asTeam($this, $owner)->postJson(DESK.'/team', $new)->assertCreated()->json('data.people');
    $nora = collect($people)->firstWhere('email', $email);
    expect($nora['invited'])->toBeTrue();
    asTeam($this, $owner)->postJson(DESK.'/team', $new)->assertJsonValidationErrors('email');
    $token = '';
    Mail::assertQueued(TeamLetter::class, function (TeamLetter $m) use ($email, &$token): bool {
        $token = Str::after($m->path, '#');

        return $m->hasTo($email);
    });
    Auth::forgetGuards();
    $this->postJson(DESK.'/team/accept', ['token' => $token, 'password' => 'corta'])->assertJsonValidationErrors('password');
    $this->postJson(DESK.'/team/accept', ['token' => $token, 'password' => 'una-clave-bien-larga'])->assertNoContent();
    $this->postJson(DESK.'/team/accept', ['token' => $token, 'password' => 'otra-clave-bien-larga'])->assertUnprocessable();
    $this->postJson(DESK.'/session', ['email' => $email, 'password' => 'una-clave-bien-larga'])->assertOk();

    $account = PlatformAdmin::query()->where('email', $email)->firstOrFail();
    asTeam($this, $account)->getJson(DESK.'/support')->assertOk();
    $change = ['name' => 'Nora Paz', 'role_ids' => [$roles['Soporte']], 'active' => false];
    asTeam($this, $owner)->putJson(DESK."/team/{$account->id}", $change)->assertOk();
    asTeam($this, $account)->getJson(DESK.'/support')->assertUnauthorized();
});

it('no queda sin dueño, y quien no lo es no da más de lo que puede', function (): void {
    $db = DB::connection('pgsql_platform');
    $db->table('platform_admins')->update(['status' => 'ACTIVE']);
    $owner = platformAdmin();
    $roles = $db->table('platform_roles')->pluck('id', 'name');
    $db->table('platform_admin_roles')->where('role_id', $roles['Dueño'])->where('admin_id', '<>', $owner->id)->delete();
    $me = ['name' => 'Dueño', 'role_ids' => [$roles['Ventas']], 'active' => true];
    asTeam($this, $owner)->putJson(DESK."/team/{$owner->id}", $me)->assertJsonValidationErrors('role_ids');
    asTeam($this, $owner)->putJson(DESK."/team/{$owner->id}", [...$me, 'role_ids' => [$roles['Dueño']], 'active' => false])->assertJsonValidationErrors('active');
    expect(fn () => $db->transaction(fn () => $db->table('platform_admin_roles')->where('role_id', $roles['Dueño'])->delete()))->toThrow(QueryException::class, 'sin un dueño');

    asTeam($this, $owner)->postJson(DESK.'/team/roles', ['name' => 'Jefatura', 'permissions' => ['team', 'support.all']])->assertOk();
    $boss = platformAdmin(role: 'Jefatura');
    expect($boss->permissions())->toBe(['support', 'support.all', 'team']);
    $other = platformAdmin(role: 'Ventas');
    foreach ([[$other->id, 'Dueño'], [$other->id, 'Contenido'], [$owner->id, 'Jefatura']] as [$person, $role]) {
        asTeam($this, $boss)->putJson(DESK."/team/$person", ['name' => 'X', 'role_ids' => [$roles[$role] ?? $db->table('platform_roles')->where('name', $role)->value('id')], 'active' => true])->assertJsonValidationErrors('role_ids');
    }
    asTeam($this, $boss)->postJson(DESK."/team/{$owner->id}/phone")->assertUnprocessable();
    asTeam($this, $boss)->postJson(DESK."/team/{$owner->id}/invite")->assertUnprocessable();
    asTeam($this, $boss)->postJson(DESK.'/team/roles', ['name' => 'Más', 'permissions' => ['leads']])->assertJsonValidationErrors('permissions');
    asTeam($this, $owner)->putJson(DESK."/team/roles/{$roles['Dueño']}", ['name' => 'Otro', 'permissions' => ['leads']])->assertNotFound();
    asTeam($this, $owner)->deleteJson(DESK."/team/roles/{$roles['Ventas']}")->assertJsonValidationErrors('role');
    expect(app(TeamStore::class)->all()['people'])->not->toBeEmpty();
});
