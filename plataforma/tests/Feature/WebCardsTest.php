<?php

declare(strict_types=1);

use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'CENTER', 'template_json' => '{"off":[]}']);
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->school->signIn('admin@ejemplo.test')->assertOk();
    $made = $this->school->call('POST', '/courses', ['title' => 'Costura', 'summary' => 'Aprende a coser.', 'is_public' => true])->json('data');
    $this->course = $made['id'];
    $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $made['sections'][0]['id'], 'type' => 'TEXT', 'title' => 'Uno', 'text' => 'x'])->assertCreated();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->price = fn (string $price, int $parts = 1) => $this->school->call('PUT', "/sales/offers/{$this->course}", ['price' => $price, 'parts' => $parts, 'listed' => true])->assertOk();
    ($this->price)('4321', 3);
    /** Cambia la sección de los cursos y publica. */
    $this->cards = function (array $change) {
        $sections = $this->school->call('GET', '/institution/web')->json('data.draft.sections');
        $saved = $this->school->call('PUT', '/institution/web', ['sections' => array_map(fn (array $s): array => $s['kind'] === 'COURSES' ? [...$s, ...$change] : $s, $sections)]);
        $saved->isOk() && $this->school->call('POST', '/institution/web/publish')->assertOk();

        return $saved;
    };
    $this->web = fn () => $this->school->call('GET', '/web')->assertOk();
    /** Conecta una cuenta que cobra, como quedaría tras comprobar sus llaves. */
    $this->gateway = fn (array $more = []) => app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(function () use ($more): void {
        DB::table('online_gateways')->delete();
        DB::table('online_gateways')->insert(['tenant_id' => $this->school->tenant, 'provider' => 'CULQI', 'currency' => 'PEN', 'least' => '3', 'most' => '9999', 'public_key' => 'pk_live_inventada0000001', 'secret_enc' => 'x', 'secret_last' => 'abcd', 'is_live' => true, 'connected_at' => now(), ...$more]);
    }));
});

it('la tarjeta cuenta lo de siempre hasta que se elige otra cosa, y dice si da certificado y cuánto dura', function (): void {
    ($this->cards)([])->assertOk();
    $show = ($this->web)()->json('data.page.sections.1.show');
    expect($show)->toContain('PRICE', 'IMAGE', 'CONTENT')->not->toContain('CERTIFICATE')->not->toContain('ACCESS');
    ($this->web)()->assertJsonPath('data.courses.0.price', '4321.00')->assertJsonPath('data.courses.0.certificate', null)->assertJsonPath('data.courses.0.access_days', null);

    School::db()->table('courses')->where('id', $this->course)->update(['access_days' => 90]);
    School::db()->table('certificate_settings')->insert(['tenant_id' => $this->school->tenant, 'course_id' => $this->course, 'is_enabled' => true]);
    ($this->cards)(['show' => ['CERTIFICATE', 'PRICE', 'ACCESS']])->assertOk();
    // Siempre en el mismo orden, y sin lo que no existe
    ($this->web)()->assertJsonPath('data.page.sections.1.show', ['PRICE', 'ACCESS', 'CERTIFICATE'])->assertJsonPath('data.courses.0.certificate', true)->assertJsonPath('data.courses.0.access_days', 90);
    ($this->cards)(['show' => ['OTRA']])->assertUnprocessable();
});

it('un precio oculto no sale del servidor', function (): void {
    ($this->gateway)();
    $two = $this->school->call('POST', '/courses', ['title' => 'Bordado'])->json('data');
    $this->school->call('POST', "/courses/{$two['id']}/items", ['section_id' => $two['sections'][0]['id'], 'type' => 'TEXT', 'title' => 'Uno', 'text' => 'x'])->assertCreated();
    $this->school->call('POST', "/courses/{$two['id']}/publish")->assertOk();
    $this->school->call('POST', '/sales/bundles', ['title' => 'Los dos', 'summary' => null, 'price' => '8642', 'parts' => 2, 'listed' => true, 'courses' => [$this->course, $two['id']]])->assertSuccessful();
    ($this->cards)([])->assertOk();
    expect(($this->web)()->getContent())->toContain('4321.00')->toContain('8642.00');
    ($this->cards)(['show' => ['IMAGE', 'SUMMARY']])->assertOk();
    $shown = ($this->web)()->assertJsonPath('data.courses.0.price', null)->assertJsonPath('data.courses.0.modules', null)->assertJsonPath('data.courses.0.parts', 1)->assertJsonPath('data.courses.0.buy', false)->assertJsonPath('data.bundles.0.price', null);
    expect($shown->getContent())->not->toContain('4321')->not->toContain('8642');
    // Lo demás que se ocultó tampoco viaja
    $shown->assertJsonPath('data.courses.0.sections', [])->assertJsonPath('data.courses.0.access_days', null)->assertJsonPath('data.courses.0.certificate', null);
    // Quien arma la página lo sigue viendo
    $this->school->call('GET', '/institution/web')->assertJsonPath('data.courses.0.price', '4321.00');
});

it('sin marca propia también se elige qué cuenta la tarjeta', function (): void {
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['own_brand' => false]);
    ($this->cards)(['show' => ['SUMMARY']])->assertOk();
    ($this->web)()->assertJsonPath('data.page.sections.1.show', ['SUMMARY']);
});

it('ofrece comprar solo si hoy se puede completar el pago en línea', function (): void {
    ($this->cards)([])->assertOk();
    $buys = fn (): bool => ($this->web)()->json('data.courses.0.buy');
    expect($buys())->toBeFalse();
    ($this->gateway)();
    expect($buys())->toBeTrue();
    ($this->gateway)(['provider' => 'MERCADOPAGO', 'least' => '1', 'most' => '20000']);
    expect($buys())->toBeTrue();
    // Con llaves de prueba, o en otra moneda, no se cobra a nadie
    ($this->gateway)(['is_live' => false]);
    expect($buys())->toBeFalse();
    ($this->gateway)(['currency' => 'USD']);
    expect($buys())->toBeFalse();
    ($this->gateway)();
    ($this->price)('2');
    expect($buys())->toBeFalse();
    ($this->price)('20000');
    expect($buys())->toBeFalse();
    // De una vez no se puede, pero cada cuota sí
    ($this->price)('20000', 4);
    expect($buys())->toBeTrue();
    // Sin cupos
    $eva = $this->school->person(email: 'eva@ejemplo.test');
    app(TenantContext::class)->runForTenant($this->school->tenant, fn () => app(TenantContext::class)->elevate(fn () => app(CourseSeats::class)->enroll($this->course, [$eva], 'MANUAL')));
    School::db()->table('courses')->where('id', $this->course)->update(['seats' => 1]);
    expect($buys())->toBeFalse();
});

it('apagada no entrega cursos ni vista previa, pero sus avisos legales se siguen leyendo', function (): void {
    Storage::fake('files');
    $upload = fn (): string => $this->school->call('POST', '/text-files', ['file' => UploadedFile::fake()->image('foto.jpg', 900, 600), 'kind' => 'image'])->assertCreated()->json('data.id');
    [$seal, $hero] = [$upload(), $upload()];
    $this->school->call('GET', '/web/legal')->assertOk()->assertJsonPath('data', ['terms' => null, 'privacy' => null]);
    $this->school->call('PUT', '/institution/web', ['terms' => "Se paga antes. ![Sello](imagen:$seal)", 'seo_image' => $hero])->assertOk();
    ($this->cards)(['show' => ['SUMMARY']])->assertOk();
    $before = ($this->web)()->json('data');
    $this->school->call('PUT', '/institution/web/open', ['open' => false])->assertOk();

    $this->school->call('DELETE', '/session');
    foreach (['/web', '/web/page', "/web/page?curso={$this->course}", "/web/files/$hero"] as $closed) {
        $answer = $this->school->call('GET', $closed)->assertNotFound();
        expect($answer->getContent())->not->toContain('Costura');
    }
    $this->school->call('GET', '/institution')->assertJsonPath('data.web', false);
    expect($this->school->call('GET', '/web/legal')->assertOk()->json('data.terms'))->toContain('Se paga antes.');
    $this->school->call('GET', "/web/files/$seal")->assertOk();

    // Al encenderla vuelve igual
    $this->school->signIn('admin@ejemplo.test')->assertOk();
    $this->school->call('PUT', '/institution/web/open', ['open' => true])->assertOk();
    expect(($this->web)()->json('data'))->toEqual($before);
});
