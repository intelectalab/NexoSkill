<?php

declare(strict_types=1);

use App\Shared\Leads\CampaignLetter;
use App\Shared\Money\Country;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use OpenSpout\Reader\XLSX\Reader;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2026-12-21 15:00:00');
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'HIGHER']);
    // Después: cambiar el tipo reinicia la plantilla
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => '{"off":[]}']);
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->crm = fn (string $method, string $path = '', array $body = []) => $this->school->call($method, "/sales/leads$path", $body);
    $this->lead = fn (string $name, array $more = []): string => ($this->crm)('POST', '', ['name' => $name, 'email' => strtolower($name).'@ejemplo.test', 'consent' => true, 'anyway' => true, ...$more])->assertCreated()->json('data.id');
    ($this->as)('admin');
});

it('«gerentes interesados en AutoCAD» sale con dos filtros, dice a cuántos se puede escribir y solo le llega a esos', function (): void {
    $boss = fn (string $job): array => ['interest' => 'AutoCAD', 'contacts' => [['name' => 'Iván', 'job' => $job, 'email' => '', 'phone' => '', 'part' => 'DECIDES']]];
    $ana = ($this->lead)('Ana', $boss('Gerente de planta'));
    ($this->lead)('Beto', [...$boss('GERENTE'), 'consent' => false]);
    $caro = ($this->lead)('Caro', $boss('gerente'));
    ($this->crm)('PUT', "/$caro", ['no_contact' => true])->assertOk();
    ($this->lead)('Dani', $boss('Asistente'));
    ($this->lead)('Eva', ['interest' => 'Excel', 'contacts' => [['name' => 'Luz', 'job' => 'Gerente', 'email' => '', 'phone' => '']]]);
    ($this->crm)('GET', "/$ana")->assertJsonPath('data.contacts.0.part', 'DECIDES');

    $filter = '?job=gerente&plan=autocad';
    ($this->crm)('GET', $filter)->assertJsonPath('meta.total', 3);
    ($this->crm)('GET', "/campaigns/audience$filter&channel=EMAIL")->assertOk()->assertExactJson(['data' => ['total' => 3, 'can' => 1, 'without' => ['refused' => 1, 'unasked' => 1, 'address' => 0]]]);
    ($this->crm)('POST', "/campaigns$filter", ['channel' => 'EMAIL', 'name' => '', 'body' => ''])->assertJsonValidationErrors(['name', 'body']);
    ($this->crm)('POST', "/campaigns$filter", ['channel' => 'EMAIL', 'name' => 'AutoCAD, {nombre}', 'body' => 'Hola **{nombre}**, empieza en enero.'])->assertCreated()->assertJsonPath('data.count', 1);

    Mail::assertSentCount(1);
    $leave = null;
    Mail::assertSent(CampaignLetter::class, function (CampaignLetter $m) use (&$leave): bool {
        $leave = $m->leave;
        expect($m->title)->toBe('AutoCAD, Ana')->and($m->headers()->text)->toHaveKey('List-Unsubscribe');
        $m->assertSeeInHtml('Hola <strong>Ana</strong>', false);
        $m->assertSeeInHtml('Darme de baja');
        $m->assertSeeInText($m->leave);

        return $m->hasTo('ana@ejemplo.test');
    });
    ($this->crm)('GET', "/$ana")->assertJsonPath('data.notes.0.kind', 'EMAIL')->assertJsonPath('data.no_contact', false);

    // La baja, sin cuenta: abrir el enlace no basta, porque los programas de correo lo abren solos
    $this->school->call('DELETE', '/session');
    $path = (string) preg_replace('#^.*?/api/v1#', '', (string) $leave);
    $this->school->call('GET', $path)->assertOk()->assertSee('Sí, darme de baja');
    $this->school->call('POST', substr($path, 0, -3).'abc')->assertForbidden();
    $this->school->call('POST', $path)->assertOk()->assertSee('ya no te escribiremos');
    $this->school->call('POST', $path)->assertOk();
    ($this->as)('admin');
    ($this->crm)('GET', "/$ana")->assertJsonPath('data.no_contact', true)->assertJsonPath('data.notes.0.body', 'Se dio de baja desde un correo: ya no recibe publicidad.');
    ($this->crm)('GET', '/campaigns')->assertJsonPath('data.0.gone', 1)->assertJsonPath('data.0.people', 1);
    ($this->crm)('POST', "/campaigns$filter", ['channel' => 'EMAIL', 'name' => 'Otra', 'body' => 'x'])->assertJsonValidationErrorFor('name');
    Mail::assertSentCount(1);

    ($this->as)('docente');
    ($this->crm)('GET', '/campaigns')->assertForbidden();
});

it('para WhatsApp se lleva la lista con el país en cada teléfono, y lo que pasó vuelve a la ficha', function (): void {
    $ana = ($this->lead)('Ana', ['phone' => '987 654 321']);
    $beto = ($this->lead)('Beto', ['phone' => '11 2345-6789', 'phone_country' => 'AR']);
    ($this->lead)('Caro', ['phone' => '+34 612 345 678']);
    $wrong = ($this->lead)('Dani', ['phone' => '123']);
    ($this->crm)('GET', "/$ana")->assertJsonPath('data.phone', '987 654 321')->assertJsonPath('data.phone_full', '51987654321');
    ($this->crm)('GET', "/$beto")->assertJsonPath('data.phone_full', '541123456789');
    ($this->crm)('GET', "/$wrong")->assertJsonPath('data.phone_full', null);
    ($this->crm)('GET', '/campaigns/audience?channel=WHATSAPP')->assertJsonPath('data.can', 3)->assertJsonPath('data.without.address', 1);

    $send = ($this->crm)('POST', '/campaigns', ['channel' => 'WHATSAPP', 'name' => 'Enero'])->assertCreated()->assertJsonPath('data.count', 3)->json('data.id');
    $answer = ($this->crm)('GET', "/campaigns/$send/sheet")->assertOk();
    $reader = new Reader;
    $reader->open($answer->baseResponse->getFile()->getPathname());
    $rows = [];
    foreach ($reader->getSheetIterator() as $sheet) {
        foreach ($sheet->getRowIterator() as $row) {
            $rows[] = array_slice($row->toArray(), 0, 2);
        }
    }
    $reader->close();
    expect($rows)->toBe([['Teléfono', 'Nombres'], ['51987654321', 'Ana'], ['541123456789', 'Beto'], ['34612345678', 'Caro']]);

    $back = fn (string $csv) => ($this->crm)('POST', "/campaigns/$send/results", ['file' => UploadedFile::fake()->createWithContent('r.csv', $csv)]);
    $back("Nombre,Algo\nAna,x")->assertJsonValidationErrorFor('file');
    $csv = "Teléfono,Resultado\n+51 987 654 321,Respondió\n541123456789,No entregado\n999,Entregado";
    $back($csv)->assertOk()->assertExactJson(['data' => ['matched' => 2, 'unknown' => 1, 'gone' => 0]]);
    $back($csv)->assertOk();
    $notes = ($this->crm)('GET', "/$ana")->json('data.notes');
    expect(array_column($notes, 'body'))->toBe(['Campaña «Enero»: respondió.', 'Campaña **Enero**']);
    ($this->crm)('GET', '/campaigns')->assertJsonPath('data.0.answered', 1)->assertJsonPath('data.0.failed', 1);
});

it('a los teléfonos de antes no se les inventa un país: se confirman juntos', function (): void {
    $ids = [($this->lead)('Ana', ['phone' => '987654321']), ($this->lead)('Beto', ['phone' => '3001234567'])];
    app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => DB::table('sales_leads')->whereIn('id', $ids)->update(['phone_full' => null])));
    ($this->crm)('GET', '/setup')->assertJsonPath('data.unsure_phones', 2)->assertJsonPath('data.country', 'PE');
    ($this->crm)('GET', '/campaigns/audience?channel=WHATSAPP')->assertJsonPath('data.can', 0);
    ($this->crm)('GET', '/phones')->assertOk()->assertJsonCount(2, 'data');
    ($this->crm)('PUT', '/phones', ['country' => 'CO', 'ids' => $ids])->assertOk()->assertExactJson(['data' => ['done' => 1, 'wrong' => 1]]);
    ($this->crm)('PUT', '/phones', ['country' => 'PE', 'ids' => $ids])->assertOk()->assertJsonPath('data.done', 1);
    ($this->crm)('GET', '/setup')->assertJsonPath('data.unsure_phones', 0);
});

it('quien llega de un anuncio guarda su campaña, y se filtra por ella', function (): void {
    $this->school->call('POST', '/institution/web/publish')->assertOk()->assertJsonPath('data.open', true);
    $this->school->call('GET', '/institution')->assertJsonPath('data.web', true);
    // Las direcciones de la página se atienden sin cuenta
    $this->school->call('DELETE', '/session');
    $ask = ['name' => 'Rosa Díaz', 'email' => 'rosa@ejemplo.test', 'phone' => '987654321', 'consent' => true];
    $this->school->call('POST', '/web/leads', [...$ask, 'phone_country' => 'PE', 'utm' => ['source' => 'google', 'campaign' => 'AutoCAD enero', 'content' => str_repeat('x', 400), 'otra' => 'no']])->assertNoContent();
    $this->school->call('POST', '/web/leads', [...$ask, 'email' => 'luz@ejemplo.test'])->assertNoContent();
    ($this->as)('admin');
    ($this->crm)('GET', '/setup')->assertJsonPath('data.campaigns', ['AutoCAD enero']);
    $id = ($this->crm)('GET', '?campaign=autocad%20ENERO')->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.source', 'WEB')->json('data.0.id');
    ($this->crm)('GET', "/$id")->assertJsonPath('data.campaign.source', 'google')->assertJsonPath('data.phone_full', '51987654321');
    // Se puede guardar como vista
    ($this->crm)('POST', '/views', ['name' => 'Google', 'shared' => false, 'filters' => ['campaign' => 'AutoCAD enero']])->assertOk()->assertJsonPath('data.views.0.filters.campaign', 'AutoCAD enero');
});

it('entiende un teléfono con el país de donde es', function (string $written, string $country, ?string $full): void {
    expect(Country::phone($written, $country))->toBe($full);
})->with([
    ['987 654 321', 'PE', '51987654321'], ['01 4567890', 'PE', '5114567890'], ['51987654321', 'PE', '51987654321'], ['+51 987654321', 'AR', '51987654321'], ['0051987654321', 'AR', '51987654321'],
    ['12', 'PE', null], ['987654321987', 'PE', null], ['9 11 2345 6789', 'AR', '5491123456789'], ['3001234567', 'CO', '573001234567'], ['+0123', 'PE', null],
]);

it('filtra por el país del teléfono, también para una campaña', function (): void {
    ($this->lead)('Ana', ['phone' => '987654321']);
    ($this->crm)('GET', '/setup')->assertJsonPath('data.countries', ['PE']);
    ($this->lead)('Beto', ['phone' => '3001234567', 'phone_country' => 'CO']);
    ($this->lead)('Caro', ['phone' => '8095551234', 'phone_country' => 'DO']);
    ($this->lead)('Dani', ['phone' => '3055551234', 'phone_country' => 'US']);
    ($this->lead)('Eva');
    expect(($this->crm)('GET', '/setup')->json('data.countries'))->toEqualCanonicalizing(['PE', 'CO', 'DO', 'US']);
    foreach (['CO' => 'Beto', 'DO' => 'Caro', 'US' => 'Dani'] as $country => $name) {
        ($this->crm)('GET', "?country=$country")->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.name', $name);
    }
    ($this->crm)('GET', '?country=XX')->assertJsonValidationErrorFor('country');
    ($this->crm)('GET', '/campaigns/audience?channel=WHATSAPP&country=CO')->assertJsonPath('data.total', 1)->assertJsonPath('data.can', 1);
    ($this->crm)('POST', '/views', ['name' => 'Colombia', 'shared' => false, 'filters' => ['country' => 'CO']])->assertOk();
});

it('por WhatsApp cada uno lleva su enlace de baja, y quien responde «baja» no recibe más', function (): void {
    $ids = [];
    foreach (['Ana' => '987654321', 'Beto' => '987654322', 'Caro' => '987654323', 'Dani' => '987654324'] as $name => $phone) {
        $ids[$name] = ($this->lead)($name, ['phone' => $phone]);
    }
    $send = ($this->crm)('POST', '/campaigns', ['channel' => 'WHATSAPP', 'name' => 'Enero'])->assertCreated()->json('data.id');
    $reader = new Reader;
    $reader->open(($this->crm)('GET', "/campaigns/$send/sheet")->assertOk()->baseResponse->getFile()->getPathname());
    $links = [];
    foreach ($reader->getSheetIterator() as $sheet) {
        foreach ($sheet->getRowIterator() as $row) {
            $cells = $row->toArray();
            $links[$cells[1]] = end($cells);
        }
    }
    $reader->close();
    expect($links['Nombres'])->toBe('Enlace de baja')->and($links['Ana'])->toContain($ids['Ana']);

    $csv = "Teléfono,Estado,Respuesta\n51987654322,Entregado,BAJA\n51987654323,No contactado,\n51987654324,Leído,No me escriban más";
    $back = fn () => ($this->crm)('POST', "/campaigns/$send/results", ['file' => UploadedFile::fake()->createWithContent('r.csv', $csv)]);
    $back()->assertOk()->assertExactJson(['data' => ['matched' => 3, 'unknown' => 0, 'gone' => 2]]);
    $back()->assertOk();
    ($this->crm)('GET', "/{$ids['Beto']}")->assertJsonPath('data.no_contact', true)->assertJsonCount(3, 'data.notes');
    ($this->crm)('GET', "/{$ids['Caro']}")->assertJsonPath('data.no_contact', false);
    ($this->crm)('GET', '/campaigns')->assertJsonPath('data.0.gone', 2)->assertJsonPath('data.0.failed', 1);

    $this->school->call('DELETE', '/session');
    $path = (string) preg_replace('#^.*?/api/v1#', '', (string) $links['Ana']);
    $this->school->call('POST', $path)->assertOk();
    ($this->as)('admin');
    ($this->crm)('GET', "/{$ids['Ana']}")->assertJsonPath('data.no_contact', true)->assertJsonPath('data.notes.0.body', 'Se dio de baja desde un mensaje de WhatsApp: ya no recibe publicidad.');
});
