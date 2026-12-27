<?php

declare(strict_types=1);

use App\Modules\Platform\Infrastructure\InstitutionStore;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Shared\Leads\LeadLetter;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-03-10 15:00:00');
    $this->db = DB::connection('pgsql_platform');
    $this->owner = platformAdmin();
    $this->open = function (string $name): string {
        // La base no viaja en el tiempo con la prueba: el aula empieza «hoy»
        $id = app(InstitutionStore::class)->create(['name' => $name, 'slug' => Str::lower(Str::random(12)), 'listed' => false, 'own_brand' => false, 'brand_color' => '#0b6f5a', 'level' => 'SCHOOL', 'contact_email' => null, 'contact_phone' => null], $this->owner->id);
        $this->db->table('tenants')->where('id', $id)->update(['created_at' => now()]);

        return $id;
    };
    $this->call_ = fn (string $method, string $path, array $data = [], ?PlatformAdmin $as = null) => asTeam($this, $as ?? $this->owner)->json($method, 'https://'.config('tenancy.admin_host')."/api/v1/platform$path", $data);
    $this->plan = fn (string $client, array $change): bool => $this->db->table('tenant_subscriptions')->insert(['tenant_id' => $client, 'plan_id' => $this->db->table('plans')->where('audience', 'INSTITUTION')->whereNull('trial_days')->value('id'), 'plan_name' => 'Profesional', 'is_trial' => false, 'price' => 590, 'period' => 'MONTH', 'started_on' => '2027-02-10', 'ends_on' => '2027-03-20', 'limits_json' => '{"STUDENTS":10}', ...$change]);
    $this->of = fn (string $client): array => collect(($this->call_)('GET', '/crm/clients')->assertOk()->json('data'))->firstWhere('id', $client);
});

it('un cliente nuevo empieza con sus cuatro tareas, y lo hecho queda en su historial', function (): void {
    $id = ($this->open)('Colegio Nuevo');
    $card = ($this->call_)('GET', "/crm/clients/$id")->assertOk()->json('data');
    expect(array_column($card['tasks'], 'on'))->toBe(['2027-03-11', '2027-03-14', '2027-03-20', '2027-03-30'])->and($card['health'])->toBe('GOOD')->and($card['reasons'])->toBe([]);

    $task = $card['tasks'][0]['id'];
    $done = ($this->call_)('PUT', "/crm/clients/$id/tasks/$task", ['done' => true])->assertOk()->json('data');
    expect($done['notes'][0])->toMatchArray(['kind' => 'SYSTEM', 'body' => 'Hecho: Llamada de bienvenida', 'author' => 'Equipo'])->and($done['next']['title'])->toBe('Comprobar que subió a sus usuarios');
    ($this->call_)('POST', "/crm/clients/$id/tasks", ['title' => '', 'due_on' => 'x'])->assertJsonValidationErrors(['title', 'due_on']);
    ($this->call_)('POST', "/crm/clients/$id/tasks", ['title' => 'Visitarlos', 'due_on' => '2027-03-09', 'due_time' => '15:30'])->assertOk()->assertJsonPath('data.next.title', 'Visitarlos')->assertJsonPath('data.next.time', '15:30');

    // En la lista de todas, lo pendiente va primero y por fecha
    $all = collect(($this->call_)('GET', '/crm/tasks')->assertOk()->json('data'))->where('of.id', $id)->values()->all();
    expect($all[0])->toMatchArray(['title' => 'Visitarlos', 'whose' => 'CLIENT', 'done' => false, 'of' => ['id' => $id, 'name' => 'Colegio Nuevo']])->and(end($all)['done'])->toBeTrue();
    ($this->call_)('DELETE', "/crm/clients/$id/tasks/$task")->assertOk();
    ($this->call_)('DELETE', "/crm/clients/$id/tasks/$task")->assertNotFound();
});

it('dice cómo está cada cliente y por qué', function (): void {
    $late = ($this->open)('Colegio Vencido');
    ($this->plan)($late, ['started_on' => '2020-01-01', 'ends_on' => $this->db->scalar('select (current_date - 3)::text')]);
    $gone = ($this->open)('Colegio Suspendido');
    ($this->call_)('POST', "/institutions/$gone/suspend", ['reason' => 'Precio'])->assertSuccessful();
    $quiet = ($this->open)('Colegio Callado');
    $this->db->table('tenants')->where('id', $quiet)->update(['created_at' => '2027-01-01']);
    $trial = ($this->open)('Colegio de Prueba');
    ($this->plan)($trial, ['is_trial' => true, 'price' => 0, 'ends_on' => '2027-03-13']);

    expect(($this->of)($late))->toMatchArray(['health' => 'RISK', 'reasons' => ['LATE']])
        ->and(($this->of)($gone))->toMatchArray(['health' => 'RISK', 'reasons' => ['SUSPENDED']])
        ->and(($this->of)($quiet))->toMatchArray(['health' => 'WATCH', 'reasons' => ['QUIET']])
        ->and(($this->of)($trial))->toMatchArray(['health' => 'WATCH', 'reasons' => ['TRIAL_ENDS']]);
    ($this->call_)('GET', "/crm/clients/$gone")->assertJsonPath('data.notes.0.body', 'Se dio de baja: Precio');

    // Hablar con él lo saca de «nadie le escribe»
    ($this->call_)('POST', "/crm/clients/$quiet/notes", ['kind' => 'CALL', 'body' => 'Está contenta con el banco.'])->assertOk();
    $this->db->table('platform_clients_notes')->where('client_id', $quiet)->update(['created_at' => now()]);
    expect(($this->of)($quiet)['health'])->toBe('GOOD');
    ($this->call_)('POST', "/crm/clients/$quiet/notes", ['kind' => 'SYSTEM', 'body' => 'x'])->assertJsonValidationErrorFor('kind');
});

it('guarda sus personas y les escribe solo a ellas', function (): void {
    $id = ($this->open)('Colegio Uno');
    ($this->call_)('POST', "/crm/clients/$id/contacts", ['name' => 'Rosa Paz'])->assertJsonValidationErrorFor('email');
    $contact = ($this->call_)('POST', "/crm/clients/$id/contacts", ['name' => 'Rosa Paz', 'job' => 'Directora', 'email' => 'rosa@colegio.test'])->assertOk()->json('data.contacts.0.id');
    ($this->call_)('PUT', "/crm/clients/$id/contacts/$contact", ['name' => 'Rosa Paz', 'phone' => '999 888 777', 'email' => 'rosa@colegio.test'])->assertOk()->assertJsonPath('data.contacts.0.job', null);

    $letter = ['subject' => 'Tu plan', 'body' => 'Hola, Rosa.'];
    ($this->call_)('POST', "/crm/clients/$id/mail", ['to' => 'otra@persona.test', ...$letter])->assertJsonValidationErrorFor('to');
    ($this->call_)('POST', "/crm/clients/$id/mail", ['to' => 'rosa@colegio.test', ...$letter])->assertOk()->assertJsonPath('data.notes.0.kind', 'EMAIL');
    Mail::assertQueued(LeadLetter::class, 1);

    // El contacto de otro cliente no se toca desde aquí
    $other = ($this->open)('Colegio Dos');
    ($this->call_)('DELETE', "/crm/clients/$other/contacts/$contact")->assertNotFound();
    ($this->call_)('DELETE', "/crm/clients/$id/contacts/$contact")->assertOk()->assertJsonPath('data.contacts', []);

    ($this->call_)('PUT', "/crm/clients/$id", ['owner_id' => $this->owner->id, 'tags' => ['Varias sedes', 'Con "Moodle"']])->assertOk()->assertJsonPath('data.owner', 'Equipo')->assertJsonPath('data.tags', ['Varias sedes', 'Con "Moodle"']);
    ($this->call_)('PUT', "/crm/clients/$id", ['owner_id' => platformAdmin(role: 'Soporte')->id, 'tags' => []])->assertJsonValidationErrorFor('owner_id');
});

it('lo que se sabía del prospecto pasa a la ficha del cliente', function (): void {
    $lead = $this->db->table('platform_leads')->insertGetId(['name' => 'Luis Cano', 'email' => 'luis@colegio.test', 'interest' => 'Colegio Tres', 'source' => 'MANUAL', 'owner_id' => $this->owner->id, 'amount' => 300, 'stage_id' => $this->db->table('platform_leads_stages')->where('kind', 'NEW')->value('id')]);
    $this->db->table('platform_leads_contacts')->insert(['lead_id' => $lead, 'name' => 'Elva Ríos', 'phone' => '999111222']);
    ($this->call_)('POST', "/leads/$lead/client", ['name' => 'Colegio Tres', 'slug' => 'tres-'.Str::lower(Str::random(8)), 'listed' => false, 'own_brand' => false, 'brand_color' => '#0b6f5a', 'level' => 'SCHOOL', 'trial' => false, 'invite' => false])->assertSuccessful();
    $id = $this->db->table('platform_leads')->where('id', $lead)->value('client_id');
    $card = ($this->call_)('GET', "/crm/clients/$id")->assertOk()->json('data');
    expect($card['owner'])->toBe('Equipo')->and(array_column($card['contacts'], 'name'))->toBe(['Elva Ríos', 'Luis Cano']);
});

it('cada quien ve en el panel solo lo de su rol', function (): void {
    // En esta base quedan aulas de otras pruebas: se mira lo que cambia
    $before = ($this->call_)('GET', '/dashboard?days=7')->assertOk()->json('data');
    $mark = Str::random(10);
    $id = ($this->open)("Colegio $mark");
    ($this->plan)($id, ['plan_name' => $mark]);
    ($this->plan)(($this->open)("Prueba $mark"), ['is_trial' => true, 'price' => 0]);
    $this->db->table('tenant_payments')->insert(['tenant_id' => $id, 'plan_name' => 'Profesional', 'kind' => 'RENEW', 'amount' => 590, 'method' => 'YAPE', 'reference' => Str::random(10), 'paid_on' => '2027-03-10', 'covers_from' => '2027-02-21', 'covers_to' => '2027-03-20', 'before_json' => '{}', 'created_by' => $this->owner->id]);
    $all = ($this->call_)('GET', '/dashboard?days=7')->assertOk()->json('data');
    $grew = fn (string $key): float => round((float) data_get($all, $key) - (float) data_get($before, $key), 2);
    expect($grew('money.monthly'))->toBe(590.0)->and($grew('money.paid.now'))->toBe(590.0)->and($grew('money.paid.series.6.now'))->toBe(590.0)
        ->and($grew('clients.active'))->toBe(2.0)->and($grew('clients.trials'))->toBe(1.0)->and($grew('clients.late'))->toBe(0.0)->and($all['clients']['plans'])->toContain(['name' => $mark, 'count' => 1])
        ->and($all['sales']['stages'][0]['name'])->toBe('Nuevo')->and($all['support'])->toHaveKeys(['open', 'waiting']);
    ($this->call_)('GET', '/dashboard?days=8')->assertUnprocessable();

    $sales = platformAdmin(role: 'Ventas');
    expect(($this->call_)('GET', '/dashboard?days=30', [], $sales)->assertOk()->json('data'))->money->toBeNull()->support->toBeNull()->sales->not->toBeNull();
    ($this->call_)('GET', '/crm/clients', [], $sales)->assertOk();
    $support = platformAdmin(role: 'Soporte');
    ($this->call_)('GET', '/crm/clients', [], $support)->assertForbidden();
    ($this->call_)('GET', "/crm/clients/$id", [], $support)->assertForbidden();
    ($this->call_)('GET', '/team/audit', [], $sales)->assertForbidden();
    ($this->call_)('GET', '/team/audit?q='.$mark)->assertOk()->assertJsonPath('meta.total', 2)->assertJsonPath('data.0.action', 'institution.created')->assertJsonPath('data.1.institution', "Colegio $mark");
});

it('la aplicación de las aulas no lee el seguimiento', function (string $table): void {
    expect(fn () => DB::connection('pgsql')->table($table)->count())->toThrow(QueryException::class);
})->with(['platform_clients', 'platform_clients_notes', 'platform_clients_tasks', 'platform_clients_contacts']);
