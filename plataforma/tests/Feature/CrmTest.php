<?php

declare(strict_types=1);

use App\Modules\Platform\Application\TeamLetter;
use App\Shared\Leads\CampaignLetter;
use App\Shared\Leads\LeadLetter;
use App\Shared\Leads\LeadSheet;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use OpenSpout\Reader\XLSX\Reader;
use Tests\Support\School;

const CRM = 'http://admin.nexoskill.test/api/v1/platform/leads';

beforeEach(function (): void {
    Mail::fake();
    // En el pasado: la bandeja de salida mira también el reloj de la base
    $this->travelTo('2026-12-21 15:00:00');
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'HIGHER', 'template_json' => '{"off":[]}']);
    $this->admin = $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->eva = $this->school->person('COORDINATOR', 'eva@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->crm = fn (string $method, string $path = '', array $body = []) => $this->school->call($method, "/sales/leads$path", $body);
    $this->lead = fn (string $name, array $more = []): string => ($this->crm)('POST', '', ['name' => $name, 'email' => Str::slug($name).'@ejemplo.test', 'consent' => true, ...$more])->assertCreated()->json('data.id');
    $this->stage = fn (string $name): string => array_column(($this->crm)('GET', '/setup')->json('data.stages'), 'id', 'name')[$name];
    ($this->as)('admin');
});

it('el tablero suma cada etapa, y mover una tarjeta queda en su actividad', function (): void {
    $id = ($this->lead)('Ana Paz');
    ($this->lead)('Beto Ruiz');
    ($this->crm)('PUT', "/$id", ['amount' => '590.50', 'close_on' => '2027-01-20'])->assertOk()->assertJsonPath('data.amount', '590.50')->assertJsonPath('data.owner_id', $this->admin);
    ($this->crm)('PUT', "/$id", ['stage_id' => ($this->stage)('Por matricularse')])->assertOk()->assertJsonPath('data.notes.0.body', 'Pasó de «Nuevo» a «Por matricularse».')->assertJsonPath('data.notes.0.kind', 'SYSTEM');
    $board = collect(($this->crm)('GET', '/board')->assertOk()->json('data'));
    expect($board->pluck('count')->all())->toBe([1, 0, 1, 0, 0])->and($board[2]['amount'])->toBe('590.50')->and($board[2]['data'][0]['name'])->toBe('Ana Paz');
    ($this->crm)('GET', '/setup')->assertJsonPath('data.summary', ['today' => 0, 'open' => '590.50', 'expected' => ['month' => '2027-01', 'amount' => '413.35'], 'one_of' => null]);

    // Una etapa que no es de esta institución no sirve
    ($this->crm)('PUT', "/$id", ['stage_id' => (string) Str::uuid()])->assertJsonValidationErrorFor('stage_id');
    ($this->crm)('PUT', "/$id", ['stage_id' => ($this->stage)('No se matriculó')])->assertJsonValidationErrorFor('lost_reason');
    ($this->crm)('PUT', "/$id", ['stage_id' => ($this->stage)('No se matriculó'), 'lost_reason' => 'Muy caro'])->assertOk()->assertJsonPath('data.lost_reason', 'Muy caro');
    ($this->crm)('PUT', "/$id", ['stage_id' => ($this->stage)('Se matriculó')])->assertOk()->assertJsonPath('data.lost_reason', null);
    $forecast = ($this->crm)('GET', '/forecast')->assertOk()->json('data');
    expect($forecast['months'])->toContain(['month' => '2026-12', 'open' => '0', 'likely' => '0', 'count' => 0, 'won' => '590.50'])->and($forecast['sources'][0])->toBe(['source' => 'MANUAL', 'closed' => 1, 'won' => 1]);
});

it('lo que sigue es la tarea más próxima, y al hacerla pasa la siguiente', function (): void {
    $id = ($this->lead)('Ana Paz');
    ($this->crm)('GET', '?when=NONE')->assertJsonCount(1, 'data');
    ($this->crm)('POST', "/$id/tasks", ['title' => 'Enviar propuesta', 'on' => '2026-12-23'])->assertOk();
    ($this->crm)('POST', "/$id/tasks", ['title' => 'Demo', 'kind' => 'MEETING', 'on' => '2026-12-20'])->assertJsonValidationErrorFor('time');
    $open = ($this->crm)('POST', "/$id/tasks", ['title' => 'Demo', 'kind' => 'MEETING', 'on' => '2026-12-20', 'time' => '11:00', 'url' => 'https://meet.ejemplo.test/a', 'invite' => true])->assertOk()->assertJsonPath('data.next.title', 'Demo')->assertJsonPath('data.next.time', '11:00')->json('data');
    Mail::assertSent(LeadLetter::class, fn (LeadLetter $m): bool => $m->hasTo('ana-paz@ejemplo.test') && str_contains($m->body, 'domingo 20 de diciembre a las 11:00') && $m->hasReplyTo('admin@ejemplo.test'));
    ($this->crm)('GET', '?when=LATE')->assertJsonCount(1, 'data');
    ($this->crm)('GET', '/setup')->assertJsonPath('data.summary.today', 1);
    ($this->crm)('GET', '/agenda')->assertJsonCount(2, 'data')->assertJsonPath('data.0.lead.name', 'Ana Paz')->assertJsonPath('data.0.on', '2026-12-20');
    ($this->crm)('PUT', "/$id/tasks/{$open['next']['id']}", ['done' => true])->assertJsonPath('data.next.title', 'Enviar propuesta')->assertJsonPath('data.notes.0.body', 'Hecho: Demo.');
    // Al cerrar ya no queda nada por hacer
    ($this->crm)('PUT', "/$id", ['stage_id' => ($this->stage)('Se matriculó')])->assertJsonPath('data.next', null);
});

it('avisa si ya hay alguien con el mismo correo o teléfono', function (): void {
    $id = ($this->lead)('Ana Paz', ['phone' => '+51 999-111-222']);
    ($this->crm)('POST', '', ['name' => 'Anita', 'phone' => '999111222'])->assertStatus(409)->assertJsonPath('twins.0.id', $id);
    $again = ($this->crm)('POST', '', ['name' => 'Anita', 'phone' => '999111222', 'anyway' => true])->assertCreated()->assertJsonPath('data.twins.0.id', $id)->json('data.id');
    ($this->crm)('PUT', "/$again", ['ruc' => '20123'])->assertJsonValidationErrorFor('ruc');
    ($this->crm)('PUT', "/$again", ['phone' => ''])->assertJsonValidationErrorFor('email');
});

it('a quien pide que no lo contacten no se le escribe, ni solo ni con otros', function (): void {
    $ana = ($this->lead)('Ana Paz');
    $beto = ($this->lead)('Beto Ruiz');
    $sin = ($this->lead)('Sin Permiso', ['consent' => false]);
    ($this->crm)('PUT', "/$ana", ['no_contact' => true])->assertJsonPath('data.notes.0.body', 'Pidió que no lo contacten.');
    ($this->crm)('POST', "/$ana/mail", ['subject' => 'Hola', 'body' => 'x'])->assertJsonValidationErrorFor('subject');
    ($this->crm)('POST', '/several', ['ids' => [$ana, $beto, $sin], 'do' => 'mail', 'subject' => 'Clases de verano', 'body' => 'Empiezan **pronto**.'])->assertOk()->assertJsonPath('data', ['done' => 1, 'skipped' => 2]);
    Mail::assertSentCount(1);
    Mail::assertSent(LeadLetter::class, fn (LeadLetter $m): bool => $m->hasTo('beto-ruiz@ejemplo.test') && $m->body === 'Empiezan pronto.');
    ($this->crm)('GET', "/$beto")->assertJsonPath('data.notes.0.kind', 'EMAIL')->assertJsonPath('data.notes.0.body', "**Clases de verano**\n\nEmpiezan **pronto**.");

    ($this->crm)('POST', '/several', ['ids' => [$ana, $beto], 'do' => 'tag', 'tag' => 'Verano'])->assertJsonPath('data.done', 2);
    ($this->crm)('GET', '?tag=verano')->assertJsonCount(2, 'data');
    ($this->crm)('POST', '/several', ['ids' => [$ana], 'do' => 'owner', 'owner_id' => $this->eva])->assertJsonPath('data.done', 1);
    ($this->crm)('GET', '?owner=me')->assertJsonCount(2, 'data');
    ($this->crm)('GET', "?owner=$this->eva")->assertJsonCount(1, 'data');
});

it('una mención y un prospecto asignado le avisan a la otra persona', function (): void {
    $id = ($this->lead)('Ana Paz');
    ($this->crm)('PUT', "/$id", ['owner_id' => $this->eva])->assertOk();
    ($this->crm)('POST', "/$id/notes", ['body' => 'Quiere pagar en partes', 'kind' => 'CALL', 'minutes' => 6, 'tell' => [$this->eva]])->assertJsonPath('data.notes.0.minutes', 6)->assertJsonPath('data.notes.0.kind', 'CALL');
    $titles = School::db()->table('notifications')->where('user_id', $this->eva)->orderBy('created_at')->pluck('payload')->map(fn (string $p): string => json_decode($p, true)['title'])->all();
    expect($titles)->toBe(['Te asignaron un interesado', 'Te mencionaron en un interesado']);
    ($this->crm)('POST', "/$id/notes", ['body' => 'x', 'tell' => [$this->school->person(email: 'luis@ejemplo.test')]])->assertJsonValidationErrorFor('tell.0');
});

it('guarda contactos y propuestas, y se pueden quitar', function (): void {
    $id = ($this->lead)('Ana Paz');
    $contact = ($this->crm)('POST', "/$id/contacts", ['name' => 'Rosa', 'job' => 'Directora', 'email' => 'Rosa@Ejemplo.test'])->assertJsonPath('data.contacts.0.email', 'rosa@ejemplo.test')->json('data.contacts.0.id');
    $offer = ($this->crm)('POST', "/$id/proposals", ['title' => 'Plan anual', 'amount' => 1200, 'sent_on' => '2026-12-21', 'status' => 'SENT', 'valid_until' => '2027-01-15'])->assertJsonPath('data.proposals.0.amount', '1200.00')->json('data.proposals.0');
    ($this->crm)('PUT', "/$id/proposals/{$offer['id']}", [...$offer, 'status' => 'ACCEPTED'])->assertJsonPath('data.proposals.0.status', 'ACCEPTED');
    $other = ($this->lead)('Beto Ruiz');
    ($this->crm)('DELETE', "/$other/contacts/$contact")->assertNotFound();
    ($this->crm)('DELETE', "/$id/contacts/$contact")->assertJsonCount(0, 'data.contacts');
    ($this->crm)('DELETE', "/$id")->assertNoContent();
    foreach (['notes', 'tasks', 'contacts', 'proposals', 'moves'] as $what) {
        expect(School::db()->table("sales_leads_$what")->where('lead_id', $id)->count())->toBe(0);
    }
});

it('una vista guardada es de quien la creó, y las del equipo las ven todos sin cambiarlas', function (): void {
    ($this->crm)('POST', '/views', ['name' => 'Sin contacto', 'shared' => false, 'filters' => ['when' => 'QUIET7']])->assertOk()->assertJsonPath('data.views.0.filters.when', 'QUIET7');
    ($this->crm)('POST', '/views', ['name' => 'Rara', 'shared' => false, 'filters' => ['sql' => 'x']])->assertJsonValidationErrorFor('filters');
    $views = ($this->crm)('POST', '/views', ['name' => 'Web', 'shared' => true, 'filters' => ['source' => 'WEB']])->json('data.views');
    ($this->as)('eva');
    ($this->crm)('GET', '/setup')->assertJsonCount(1, 'data.views')->assertJsonPath('data.views.0.name', 'Web')->assertJsonPath('data.views.0.mine', false);
    foreach ($views as $view) {
        ($this->crm)('PUT', "/views/{$view['id']}", ['name' => 'Mía', 'shared' => true, 'filters' => []])->assertNotFound();
        ($this->crm)('DELETE', "/views/{$view['id']}")->assertNotFound();
    }
});

it('las etapas cambian de nombre y de orden, y una con prospectos no se quita', function (): void {
    ($this->lead)('Ana Paz');
    $stages = ($this->crm)('GET', '/setup')->json('data.stages');
    [$new, $talk, , $won, $lost] = $stages;
    ($this->crm)('PUT', '/stages', ['stages' => [[...$new, 'name' => 'En conversación'], [...$talk, 'name' => 'Nuevo'], ['name' => 'Visita', 'chance' => 55], $won, $lost]])->assertOk()
        ->assertJsonPath('data.stages.0.name', 'En conversación')->assertJsonPath('data.stages.2.name', 'Visita')->assertJsonPath('data.stages.2.kind', 'OPEN')->assertJsonCount(5, 'data.stages');
    ($this->crm)('PUT', '/stages', ['stages' => [$talk, $won, $lost]])->assertJsonValidationErrorFor('stages');
    ($this->crm)('PUT', '/stages', ['stages' => [$new, $talk, $won]])->assertJsonPath('errors.stages.0', '«No se matriculó» no se puede quitar. Puedes cambiarle el nombre.');
});

it('trae un Excel sin repetir a nadie y dice qué filas no entraron', function (): void {
    ($this->lead)('Ana Paz');
    $csv = "Nombre,Correo,Celular,Curso,Monto\nBeto Ruiz,beto@ejemplo.test,,Álgebra,\"S/ 1,200\"\nAna,ana-paz@ejemplo.test,,,\nRosa,no-es-correo,,,\n,x@ejemplo.test,,,\nBeto otra vez,BETO@ejemplo.test,,,\n";
    $file = fn (string $text) => UploadedFile::fake()->createWithContent('lista.csv', $text);
    ($this->crm)('POST', '/import', ['file' => $file("Uno,Dos\n1,2\n")])->assertJsonValidationErrorFor('file');
    ($this->crm)('POST', '/import', ['file' => $file($csv)])->assertOk()->assertJsonPath('data.created', 1)->assertJsonPath('data.repeated', [['row' => 3, 'name' => 'Ana'], ['row' => 6, 'name' => 'Beto otra vez']])
        ->assertJsonPath('data.errors.0', ['row' => 4, 'message' => 'El correo «no-es-correo» no es válido.'])->assertJsonPath('data.errors.1.message', 'Falta el nombre.');
    ($this->crm)('GET', '?source=IMPORT')->assertJsonPath('data.0.amount', '1200.00')->assertJsonPath('data.0.interest', 'Álgebra')->assertJsonPath('data.0.owner_id', $this->admin);

    ($this->crm)('PUT', '/'.($this->lead)('Malo'), ['name' => '=1+1']);
    $sheet = ($this->crm)('GET', '/export?q=1%2B1')->assertOk();
    $reader = new Reader;
    $reader->open($sheet->baseResponse->getFile()->getPathname());
    $rows = [];
    foreach ($reader->getSheetIterator() as $page) {
        foreach ($page->getRowIterator() as $row) {
            $rows[] = $row->toArray();
        }
    }
    expect($rows)->toHaveCount(2)->and($rows[0][0])->toBe('Nombres')->and($rows[1][0])->toBe("'=1+1");
});

it('una institución no ve ni toca el CRM de otra, y NexoSkill tampoco lo lee', function (): void {
    $id = ($this->lead)('Ana Paz');
    ($this->crm)('POST', "/$id/tasks", ['title' => 'Llamar', 'on' => '2026-12-21']);
    $stage = ($this->stage)('Nuevo');
    $other = new School($this);
    $other->person('COORDINATOR', 'admin@ejemplo.test');
    School::db()->table('tenant_settings')->where('tenant_id', $other->tenant)->update(['level' => 'HIGHER', 'template_json' => '{"off":[]}']);
    $other->signIn('admin@ejemplo.test')->assertOk();
    foreach (['board' => 'data.0.count', 'setup' => 'data.summary.today'] as $path => $zero) {
        $other->call('GET', "/sales/leads/$path")->assertOk()->assertJsonPath($zero, 0);
    }
    $other->call('GET', '/sales/leads/agenda')->assertJsonCount(0, 'data');
    $other->call('PUT', "/sales/leads/$id", ['name' => 'x'])->assertNotFound();
    $other->call('POST', '/sales/leads/several', ['ids' => [$id], 'do' => 'tag', 'tag' => 'x'])->assertJsonPath('data.done', 0);
    $mine = $other->call('POST', '/sales/leads', ['name' => 'Suyo', 'phone' => '988777666'])->json('data.id');
    $other->call('PUT', "/sales/leads/$mine", ['stage_id' => $stage])->assertJsonValidationErrorFor('stage_id');
    foreach (['sales_leads', 'sales_leads_tasks', 'sales_leads_stages', 'sales_leads_views'] as $table) {
        expect(DB::connection('pgsql_platform')->table($table)->count())->toBe(0);
    }
});

it('al ganar, NexoSkill crea el aula con lo que ya sabe y su historia queda unida', function (): void {
    asTeam($this, platformAdmin());
    $id = $this->postJson(CRM, ['name' => 'Julia Soto', 'email' => 'julia@ejemplo.test', 'interest' => 'Academia Cumbre'])->assertCreated()->json('data.id');
    $slug = 'cumbre-'.Str::lower(Str::random(6));
    $form = ['name' => 'Academia Cumbre', 'slug' => $slug, 'listed' => false, 'own_brand' => false, 'brand_color' => '#114488', 'level' => 'ACADEMY', 'contact_email' => 'julia@ejemplo.test', 'contact_phone' => '', 'trial' => true, 'invite' => true, 'first_name' => 'Julia', 'last_name' => 'Soto', 'email' => 'julia@ejemplo.test'];
    $this->postJson(CRM."/$id/client", [...$form, 'email' => ''])->assertJsonValidationErrorFor('email');
    $done = $this->postJson(CRM."/$id/client", $form)->assertOk()->assertJsonPath('data.trial_until', '2027-01-20')->assertJsonPath('data.next.title', 'Termina la prueba')->json('data');
    $stages = array_column($this->getJson(CRM.'/setup')->json('data.stages'), 'kind', 'id');
    expect($stages[$done['stage_id']])->toBe('TRIAL')->and(DB::connection('pgsql_platform')->table('tenants')->where('slug', $slug)->value('id'))->toBe($done['client_id']);
    $this->getJson("http://admin.nexoskill.test/api/v1/platform/institutions?q=$slug")->assertJsonPath('data.0.lead_id', $id);
    $this->postJson(CRM."/$id/client", [...$form, 'slug' => "$slug-2"])->assertJsonValidationErrorFor('name');
});

it('ventas crea solo aulas de prueba, y quien no atiende ventas no entra', function (): void {
    asTeam($this, platformAdmin(role: 'Ventas'));
    $id = $this->postJson(CRM, ['name' => 'Julia', 'phone' => '911222333'])->assertCreated()->json('data.id');
    $slug = 'julia-'.Str::lower(Str::random(6));
    $form = ['name' => 'Aula de Julia', 'slug' => $slug, 'listed' => false, 'own_brand' => false, 'brand_color' => '#114488', 'level' => 'ACADEMY', 'contact_email' => '', 'contact_phone' => '', 'trial' => false, 'invite' => false];
    $this->postJson(CRM."/$id/client", $form)->assertJsonValidationErrorFor('trial');
    $this->postJson(CRM."/$id/client", [...$form, 'trial' => true])->assertOk()->assertJsonPath('data.trial_until', '2027-01-20');
    // Suspender o cambiar instituciones sigue siendo de otros
    $this->postJson('http://admin.nexoskill.test/api/v1/platform/institutions', $form)->assertForbidden();
    $boss = platformAdmin();
    $this->putJson(CRM."/$id", ['owner_id' => $boss->id])->assertOk();
    Mail::assertQueued(TeamLetter::class, fn (TeamLetter $m): bool => $m->hasTo($boss->email) && $m->path === "/prospectos/$id");
    asTeam($this, platformAdmin(role: 'Soporte'));
    foreach (['', '/board', '/setup', '/export', "/$id"] as $path) {
        $this->getJson(CRM.$path)->assertForbidden();
    }
});

it('dos personas anotan el mismo curso y queda uno solo; lo que no se ofrece va aparte', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Excel básico'])->assertCreated()->json('data.id');
    $one = ($this->crm)('POST', '', ['name' => 'Rosa', 'last_name' => 'Díaz Soto', 'phone' => '999111222', 'product' => $course, 'contacts' => [['name' => 'Iván Ruiz', 'job' => 'Jefe de capacitación'], ['name' => 'Eva Paz', 'job' => 'Gerente']]])->assertCreated()->json('data');
    expect($one)->toMatchArray(['name' => 'Rosa Díaz Soto', 'first_name' => 'Rosa', 'last_name' => 'Díaz Soto', 'interest' => 'Excel básico', 'product' => $course])->and(array_column($one['contacts'], 'job'))->toEqualCanonicalizing(['Jefe de capacitación', 'Gerente']);
    // Escrito a mano y de otra manera, es el mismo curso
    expect(($this->crm)('POST', '', ['name' => 'Luis Mora', 'phone' => '999111333', 'interest' => 'EXCEL basico'])->json('data'))->toMatchArray(['product' => $course, 'first_name' => 'Luis', 'last_name' => 'Mora']);
    foreach (['999111444', '999111555'] as $n => $phone) {
        ($this->crm)('POST', '', ['name' => "Ana $n", 'phone' => $phone, 'interest' => $n === 0 ? 'Power BI' : 'power bi'])->assertCreated()->assertJsonPath('data.product', null);
    }
    $setup = ($this->crm)('GET', '/setup')->json('data');
    expect($setup['interests'])->toBe(['Excel básico'])->and($setup['others'])->toHaveCount(1)->and(array_column($setup['products'], 'id'))->toContain($course);
    ($this->crm)('GET', '/forecast')->assertJsonPath('data.others.0.count', 2);
    // Cambiar el nombre del curso no pierde a sus interesados
    $this->school->call('PUT', "/courses/$course", ['title' => 'Excel desde cero'])->assertOk();
    expect(($this->crm)('GET', '?plan='.urlencode('Excel desde cero'))->json('meta.total'))->toBe(2);
    ($this->crm)('POST', '', ['name' => 'X', 'phone' => '999000000', 'product' => (string) Str::uuid()])->assertJsonValidationErrorFor('product');
});

it('un dato propio del interesado se filtra, se exporta y se importa', function (): void {
    $this->school->call('PUT', '/own-fields/leads', ['fields' => [['name' => 'País', 'kind' => 'TEXT']]])->assertOk();
    $country = $this->school->call('GET', '/own-fields/leads')->json('data.0.id');
    ($this->crm)('POST', '', ['name' => 'Rosa', 'phone' => '999111222', 'own' => [$country => 'México']])->assertCreated()->assertJsonPath("data.own.$country", 'México');
    $file = UploadedFile::fake()->createWithContent('lista.csv', "Nombres;Apellidos;Teléfono;País\nJuan;Pérez Ruiz;988777666;Colombia");
    $this->school->call('POST', '/sales/leads/import', ['file' => $file])->assertOk()->assertJsonPath('data.created', 1);
    $found = ($this->crm)('GET', "?own[$country]=colom")->assertOk()->json('data');
    expect($found)->toHaveCount(1)->and($found[0])->toMatchArray(['first_name' => 'Juan', 'last_name' => 'Pérez Ruiz']);
});

it('«Empresa» en un Excel es donde trabaja la persona, no lo que le interesa', function (): void {
    $import = fn (string $csv) => $this->school->call('POST', '/sales/leads/import', ['file' => UploadedFile::fake()->createWithContent('lista.csv', $csv)])->assertOk()->assertJsonPath('data.created', 1);
    $import("Nombre;Apellidos;Teléfono;Empresa;Curso\nAna;Paz;+51 999111222;Minera Sur;Excel");
    $ana = ($this->crm)('GET', '')->assertJsonPath('data.0.interest', 'Excel')->assertJsonPath('data.0.company', 'Minera Sur')->json('data.0.id');
    ($this->crm)('GET', "/$ana")->assertJsonPath('data.company', 'Minera Sur');
    $sheet = ($this->crm)('GET', '/export')->assertOk();
    $reader = new Reader;
    $reader->open($sheet->baseResponse->getFile()->getPathname());
    $rows = [];
    foreach ($reader->getSheetIterator() as $page) {
        foreach ($page->getRowIterator() as $row) {
            $rows[] = array_slice($row->toArray(), 2, 2);
        }
    }
    $reader->close();
    expect($rows)->toBe([['Qué le interesa', 'Empresa'], ['Excel', 'Minera Sur']]);

    // Si la institución ya tenía su propio dato «Empresa», ese manda
    $this->school->call('PUT', '/own-fields/leads', ['fields' => [['name' => 'Empresa', 'kind' => 'TEXT']]])->assertOk();
    $own = $this->school->call('GET', '/own-fields/leads')->json('data.0.id');
    $import("Nombre;Teléfono;Empresa\nBeto;999111333;Textil Norte");
    ($this->crm)('GET', '?q=Beto')->assertJsonPath("data.0.own.$own", 'Textil Norte')->assertJsonPath('data.0.company', null)->assertJsonPath('data.0.interest', null);
});

it('los interesados de NexoSkill traen su institución en «Empresa»', function (): void {
    expect(LeadSheet::columns(['Nombre', 'Correo', 'Empresa'], true))->toBe(['name' => 0, 'email' => 1, 'interest' => 2])
        ->and(LeadSheet::columns(['Nombre', 'Correo', 'Empresa'], false))->toBe(['name' => 0, 'email' => 1, 'company' => 2]);
});

it('fuera del Perú el documento de un interesado se acepta como venga', function (): void {
    $import = fn (string $document) => $this->school->call('POST', '/sales/leads/import', ['file' => UploadedFile::fake()->createWithContent('lista.csv', "Nombre;Correo;RUC\nAna;ana@ejemplo.test;$document")])->assertOk();
    $import('30-7123')->assertJsonPath('data.errors.0.message', 'El RUC lleva 11 números y el DNI, 8.');
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['country' => 'AR']);
    $import('12')->assertJsonPath('data.errors.0.message', 'El documento lleva de 4 a 20 letras o números.');
    $import('30-71234567-8')->assertJsonPath('data.created', 1);
    $id = ($this->crm)('GET', '')->json('data.0.id');
    ($this->crm)('GET', "/$id")->assertJsonPath('data.ruc', '30-71234567-8');
    ($this->crm)('PUT', "/$id", ['ruc' => 'ab 1234 x'])->assertOk()->assertJsonPath('data.ruc', 'AB1234X');
});

it('el teléfono de un contacto guarda su país, y al que ya estaba no se le inventa', function (): void {
    $id = ($this->lead)('Ana Paz', ['contacts' => [['name' => 'Iván', 'phone' => '11 2345-6789', 'phone_country' => 'AR']]]);
    ($this->crm)('GET', "/$id")->assertJsonPath('data.contacts.0.phone_full', '541123456789');
    $rosa = ($this->crm)('POST', "/$id/contacts", ['name' => 'Rosa', 'phone' => '987654321'])->assertJsonPath('data.contacts.1.phone_full', '51987654321')->json('data.contacts.1.id');
    app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => DB::table('sales_leads_contacts')->where('id', $rosa)->update(['phone_full' => null])));
    ($this->crm)('PUT', "/$id/contacts/$rosa", ['name' => 'Rosa Díaz', 'phone' => '987654321', 'phone_country' => ''])->assertJsonPath('data.contacts.1.phone_full', null);
    ($this->crm)('PUT', "/$id/contacts/$rosa", ['name' => 'Rosa Díaz', 'phone' => '987654321', 'phone_country' => 'ES'])->assertJsonPath('data.contacts.1.phone_full', '34987654321');
});

it('NexoSkill mide cuántas instituciones trajo cada campaña, y su CRM separa apellidos, plan y país', function (): void {
    asTeam($this, platformAdmin());
    $utm = ['source' => 'google', 'campaign' => $campaign = 'Colegios '.Str::random(6)];
    $ask = fn (array $more) => $this->postJson('http://nexoskill.test/api/v1/landing/leads', ['name' => 'Julia Soto Paz', 'email' => Str::lower(Str::random(9)).'@ejemplo.test', 'interest' => 'Academia Cumbre', 'consent' => true, 'utm' => $utm, ...$more])->assertNoContent();
    $ask(['phone' => '3001234567', 'phone_country' => 'CO', 'email' => $mail = Str::lower(Str::random(9)).'@ejemplo.test']);
    $ask([]);
    $filter = '?campaign='.urlencode(mb_strtolower($campaign));
    $this->getJson(CRM.$filter)->assertJsonPath('meta.total', 2);
    $one = $this->getJson(CRM."$filter&country=CO")->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.first_name', 'Julia')->assertJsonPath('data.0.last_name', 'Soto Paz')->assertJsonPath('data.0.phone_full', '573001234567')->json('data.0.id');
    $this->getJson(CRM."/$one")->assertJsonPath('data.campaign.source', 'google');
    $setup = $this->getJson(CRM.'/setup')->assertOk()->json('data');
    expect($setup['campaigns'])->toContain($campaign)->and($setup['countries'])->toContain('CO');

    // El plan va por referencia, y si cambia de nombre se ve el nuevo
    $plan = $setup['products'][0];
    $this->putJson(CRM."/$one", ['product' => $plan['id'], 'plan' => ''])->assertOk()->assertJsonPath('data.plan', $plan['title'])->assertJsonPath('data.product', $plan['id'])->assertJsonPath('data.interest', 'Academia Cumbre');
    $this->postJson(CRM."/$one/contacts", ['name' => 'Iván', 'job' => 'Director', 'part' => 'DECIDES', 'phone' => '987654321'])->assertOk()->assertJsonPath('data.contacts.0.part', 'DECIDES')->assertJsonPath('data.contacts.0.phone_full', '51987654321');
    $this->getJson(CRM."$filter&job=director")->assertJsonPath('meta.total', 1);

    $slug = 'cumbre-'.Str::lower(Str::random(6));
    $this->postJson(CRM."/$one/client", ['name' => 'Academia Cumbre', 'slug' => $slug, 'listed' => false, 'own_brand' => false, 'brand_color' => '#114488', 'level' => 'ACADEMY', 'contact_email' => '', 'contact_phone' => '', 'trial' => true, 'invite' => false])->assertOk();
    $this->getJson(CRM."/forecast$filter")->assertJsonPath('data.campaigns', [['name' => $campaign, 'count' => 2, 'won' => 0, 'clients' => 1]]);
});

it('una campaña de NexoSkill llega solo a quien aceptó, con su baja', function (): void {
    asTeam($this, platformAdmin());
    $tag = Str::lower(Str::random(9));
    $lead = fn (string $name, array $more = []): string => $this->postJson(CRM, ['name' => $name, 'last_name' => 'Paz', 'email' => Str::lower($name)."@$tag.test", 'interest' => "Colegio $tag", 'consent' => true, 'anyway' => true, ...$more])->assertCreated()->json('data.id');
    $ana = $lead('Ana', ['phone' => '3001234567', 'phone_country' => 'CO']);
    $lead('Beto', ['consent' => false]);
    $this->getJson(CRM."/campaigns/audience?q=$tag&channel=EMAIL")->assertOk()->assertJsonPath('data.can', 1)->assertJsonPath('data.without.unasked', 1);
    $this->postJson(CRM."/campaigns?q=$tag", ['channel' => 'EMAIL', 'name' => 'Hola, {nombre}', 'body' => 'Hay **novedades**.'])->assertCreated()->assertJsonPath('data.count', 1);
    $leave = null;
    Mail::assertQueued(CampaignLetter::class, function (CampaignLetter $m) use (&$leave, $tag): bool {
        $leave = $m->leave;
        $m->assertSeeInHtml('NexoSkill');

        return $m->hasTo("ana@$tag.test") && $m->title === 'Hola, Ana';
    });

    $send = $this->postJson(CRM."/campaigns?q=$tag", ['channel' => 'WHATSAPP', 'name' => "Colegios $tag"])->assertCreated()->json('data.id');
    $this->getJson(CRM."/campaigns/$send/sheet")->assertOk();
    $this->post(CRM."/campaigns/$send/results", ['file' => UploadedFile::fake()->createWithContent('r.csv', "Teléfono,Resultado\n573001234567,Respondió")])->assertOk()->assertJsonPath('data.matched', 1);
    $this->getJson(CRM."/$ana")->assertJsonPath('data.notes.0.body', "Campaña «Colegios {$tag}»: respondió.");

    // Sin cuenta, en el sitio de NexoSkill
    $path = 'http://nexoskill.test'.parse_url((string) $leave, PHP_URL_PATH).'?'.parse_url((string) $leave, PHP_URL_QUERY);
    $this->get($path)->assertOk()->assertSee('Sí, darme de baja')->assertDontSee('Si estudias aquí');
    $this->post(substr($path, 0, -3).'abc')->assertForbidden();
    $this->post($path)->assertOk()->assertSee('ya no te escribiremos');
    $this->getJson(CRM."/$ana")->assertJsonPath('data.no_contact', true);
    $this->getJson(CRM."/campaigns/audience?q=$tag&channel=EMAIL")->assertJsonPath('data.can', 0)->assertJsonPath('data.without.refused', 1);

    asTeam($this, platformAdmin(role: 'Soporte'));
    $this->getJson(CRM.'/campaigns')->assertForbidden();
    // Los de NexoSkill no se leen desde una institución
    expect(fn () => DB::table('platform_leads_sent')->count())->toThrow(QueryException::class);
});
