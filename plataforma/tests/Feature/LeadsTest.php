<?php

declare(strict_types=1);

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\TeamStore;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'HIGHER']);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => '{"off":[]}']);
    $this->admin = $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->luis = $this->school->person(email: 'luis@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->out = fn () => $this->school->call('DELETE', '/session');
    $this->open = function (): void {
        $this->school->call('POST', '/institution/web/publish')->assertOk()->assertJsonPath('data.open', true);
    };
    $this->lead = ['name' => 'Rocío Paz', 'email' => 'Rocio@Ejemplo.test', 'phone' => '', 'message' => '¿Hay clases los sábados?', 'consent' => true];
    $this->team = function (): void {
        $admin = new PlatformAdmin(['email' => Str::lower(Str::random(8)).'@nexoskill.test', 'full_name' => 'Equipo Uno', 'password_hash' => 'clave-de-prueba']);
        $admin->save();
        app(TeamStore::class)->makeOwner($admin->id);
        $this->actingAs($admin, 'platform')->withSession([PlatformAdmin::STAMP => $admin->refresh()->stamp()]);
    };
    ($this->as)('admin');
});

it('la página de cursos se ve solo encendida, y no trae nada de adentro', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Álgebra', 'is_public' => true])->json('data.id');
    $section = $this->school->call('POST', "/courses/$course/sections", ['title' => 'Módulo 1'])->json('data.sections.0.id');
    $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'LINK', 'title' => 'Bienvenida', 'url' => 'https://ejemplo.test/reservado'])->assertCreated();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    $this->school->call('PUT', "/sales/offers/$course", ['price' => '80', 'parts' => 2, 'listed' => true])->assertOk();
    ($this->out)();
    $this->school->call('GET', '/web')->assertNotFound();
    $this->school->call('POST', '/web/leads', $this->lead)->assertNotFound();
    $this->school->call('GET', '/institution')->assertJsonPath('data.web', false);

    ($this->as)('admin');
    ($this->open)();
    ($this->out)();
    $page = $this->school->call('GET', '/web')->assertOk()->assertJsonPath('data.courses.0.title', 'Álgebra')->assertJsonPath('data.courses.0.price', '80.00')->assertJsonPath('data.courses.0.parts', 2);
    expect($page->getContent())->not->toContain('reservado')->not->toContain('Bienvenida')->not->toContain('enrolled');
    $this->school->call('GET', '/institution')->assertJsonPath('data.web', true);

    $this->school->call('POST', '/web/leads', [...$this->lead, 'product_id' => $course, 'interest' => 'Otra cosa'])->assertNoContent();
    ($this->as)('admin');
    $this->school->call('GET', '/sales/leads')->assertJsonPath('data.0.interest', 'Álgebra')->assertJsonPath('data.0.email', 'rocio@ejemplo.test');
    $told = json_decode((string) School::db()->table('notifications')->where('user_id', $this->admin)->where('dedupe_key', 'like', 'lead:%')->value('payload'), true);
    expect($told['title'])->toBe('Rocío Paz quiere información')->and($told['body'])->toBe('Le interesa «Álgebra».');
    // Si deja de vender, el curso que marcó se sigue anunciando, sin precio ni a dónde pedir información
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => '{"off":["sales"]}']);
    $this->school->call('GET', '/web')->assertOk()->assertJsonPath('data.courses.0.price', null)->assertJsonPath('data.courses.0.buy', false)->assertJsonPath('data.sells', false);
    ($this->out)();
    $this->school->call('POST', '/web/leads', $this->lead)->assertNotFound();
});

it('muestra las portadas de lo que vende, y ninguna otra', function (): void {
    Storage::fake('files');
    $library = $this->school->picture($this->admin);
    $photo = fn () => UploadedFile::fake()->image('foto.jpg', 900, 600);
    $image = $this->school->call('POST', '/images', ['file' => $photo(), 'alt' => 'Portada de Álgebra', 'author' => 'Rosa Quispe', 'license' => 'OWN'])->assertCreated()->json('data');
    $course = $this->school->call('POST', '/courses', ['title' => 'Álgebra', 'is_public' => true])->json('data.id');
    $this->school->call('PUT', "/courses/$course/cover", ['cover' => ['background' => 'white', 'image' => ['id' => $image['id'], 'ratio' => $image['ratio']], 'elements' => []]])->assertOk();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    $this->school->call('PUT', "/sales/offers/$course", ['price' => '80', 'parts' => 1, 'listed' => true, 'featured' => true])->assertOk()->assertJsonPath('data.0.featured', true);
    ($this->open)();
    ($this->out)();
    $this->school->call('GET', '/web')->assertOk()->assertJsonPath('data.courses.0.featured', true)->assertJsonPath('data.courses.0.cover.image.url', "/api/v1/web/pictures/{$image['id']}");
    $this->school->call('GET', "/web/pictures/{$image['id']}")->assertOk()->assertHeader('Content-Type', 'image/webp');
    $this->school->call('GET', "/web/pictures/$library")->assertNotFound();
    ($this->as)('admin');
    $this->school->call('PUT', '/institution/web/open', ['open' => false])->assertOk()->assertJsonPath('data.open', false);
    ($this->out)();
    $this->school->call('GET', "/web/pictures/{$image['id']}")->assertNotFound();
});

it('pide un modo de responder y permiso para escribir', function (array $change, string $field): void {
    ($this->open)();
    ($this->out)();
    $this->school->call('POST', '/web/leads', [...$this->lead, ...$change])->assertJsonValidationErrorFor($field);
})->with([[['email' => ''], 'email'], [['consent' => false], 'consent'], [['name' => ' '], 'name'], [['phone' => 'javascript:1'], 'phone']]);

it('nadie llena la lista con el mismo correo', function (): void {
    ($this->open)();
    ($this->out)();
    foreach (range(1, 5) as $_) {
        $this->school->call('POST', '/web/leads', $this->lead)->assertNoContent();
    }
    $this->school->call('POST', '/web/leads', $this->lead)->assertTooManyRequests();
});

it('un prospecto se busca, y al borrarlo se va con su historial', function (): void {
    $id = $this->school->call('POST', '/sales/leads', ['name' => 'Tomás', 'phone' => '999 111 222', 'interest' => 'Física'])->assertCreated()->assertJsonPath('data.source', 'MANUAL')->assertJsonPath('data.consented', false)->json('data.id');
    $this->school->call('POST', "/sales/leads/$id/notes", ['body' => 'Prefiere los sábados'])->assertOk()->assertJsonPath('data.notes.0.body', 'Prefiere los sábados')->assertJsonCount(1, 'data.notes');
    $this->school->call('GET', '/sales/leads?q=999')->assertJsonCount(1, 'data');
    $this->school->call('GET', '/sales/leads?q=%25')->assertJsonCount(0, 'data');

    ($this->as)('luis');
    $this->school->call('GET', '/sales/leads')->assertForbidden();
    ($this->as)('admin');
    $this->school->call('DELETE', "/sales/leads/$id")->assertNoContent();
    $this->school->call('GET', "/sales/leads/$id")->assertNotFound();
    expect(School::db()->table('sales_leads_notes')->where('lead_id', $id)->count())->toBe(0);
});

it('una institución no ve los prospectos de otra', function (): void {
    $id = $this->school->call('POST', '/sales/leads', ['name' => 'Tomás', 'phone' => '999'])->json('data.id');
    $other = new School($this);
    $other->person('COORDINATOR', 'admin@ejemplo.test');
    $other->signIn('admin@ejemplo.test')->assertOk();
    $other->call('GET', '/sales/leads')->assertJsonCount(0, 'data');
    $other->call('GET', "/sales/leads/$id")->assertNotFound();
});

it('quien se interesa por NexoSkill escribe desde la portada y lo atiende el equipo', function (): void {
    $this->getJson(PLATFORM.'/leads')->assertUnauthorized();
    $this->postJson(LANDING.'/leads', ['name' => 'Ana', 'email' => $email = Str::lower(Str::random(9)).'@ejemplo.test', 'interest' => 'Colegio Los Cipreses', 'size' => 420, 'consent' => true])->assertNoContent();
    ($this->team)();
    $lead = $this->getJson(PLATFORM."/leads?q=$email")->assertOk()->assertJsonPath('data.0.size', 420)->json('data.0');
    $this->postJson(PLATFORM."/leads/{$lead['id']}/notes", ['body' => 'Llamar mañana'])->assertOk()->assertJsonPath('data.notes.0.author', 'Equipo Uno');
    $this->deleteJson(PLATFORM."/leads/{$lead['id']}")->assertNoContent();
});

it('un artículo se ve desde su fecha, y un borrador no', function (): void {
    Storage::fake(config()->string('filesystems.files_disk'));
    DB::connection('pgsql_platform')->table('platform_posts')->delete();
    $post = ['title' => 'Cómo empezar', 'slug' => 'como-empezar', 'summary' => 'Tres pasos.', 'category' => 'Guías', 'body' => "## Uno\n\nTexto", 'published_at' => null];
    $this->postJson(PLATFORM.'/posts', $post)->assertUnauthorized();
    ($this->team)();
    $id = $this->postJson(PLATFORM.'/posts', $post)->assertCreated()->json('id');
    $this->postJson(PLATFORM.'/posts', $post)->assertJsonValidationErrorFor('slug');
    $this->postJson(PLATFORM.'/posts', [...$post, 'slug' => 'Con Espacio'])->assertJsonValidationErrorFor('slug');
    $this->getJson(LANDING.'/posts/como-empezar')->assertNotFound();

    $this->putJson(PLATFORM."/posts/$id", [...$post, 'published_at' => now()->addDay()->toIso8601String()])->assertOk();
    $this->getJson(LANDING.'/posts')->assertJsonCount(0, 'data');
    $this->travel(2)->days();
    $this->getJson(LANDING.'/posts')->assertJsonPath('data.0.title', 'Cómo empezar')->assertJsonMissingPath('data.0.body');
    $this->getJson(LANDING.'/posts/como-empezar')->assertJsonPath('data.body', "## Uno\n\nTexto");
    $this->getJson(LANDING)->assertJsonPath('data.posts.0.slug', 'como-empezar');

    $image = $this->postJson(PLATFORM."/posts/$id/image", ['image' => UploadedFile::fake()->image('x.png', 900, 500)])->assertOk()->json('data.0.image');
    $this->get("http://nexoskill.test$image")->assertOk()->assertHeader('Content-Type', 'image/webp');
    $this->deleteJson(PLATFORM."/posts/$id")->assertOk()->assertJsonPath('data', []);
    $this->get("http://nexoskill.test$image")->assertNotFound();
});

it('NexoSkill sabe desde qué página le escriben y qué tipo de institución es', function (): void {
    ($this->out)();
    $this->postJson(LANDING.'/leads', [...$this->lead, 'kind' => 'banco'])->assertJsonValidationErrorFor('kind');
    $this->postJson(LANDING.'/leads', [...$this->lead, 'origin' => 'OTRA'])->assertJsonValidationErrorFor('origin');
    $this->postJson(LANDING.'/leads', [...$this->lead, 'kind' => 'school', 'origin' => 'TRIAL'])->assertNoContent();
    ($this->team)();
    $id = $this->getJson(PLATFORM.'/leads?kind=school&when=NEW7')->assertJsonPath('data.0.kind', 'school')->json('data.0.id');
    $this->getJson(PLATFORM."/leads/$id")->assertJsonPath('data.origin', 'TRIAL');
});

it('la categoría de un artículo se elige de las que hay, y una sin artículos se va sola', function (): void {
    DB::connection('pgsql_platform')->table('platform_posts')->delete();
    $names = fn (): array => DB::connection('pgsql_platform')->table('platform_post_categories')->orderBy('name')->pluck('name')->all();
    ($this->team)();
    $post = fn (string $slug, string $category): array => ['title' => 'Título', 'slug' => $slug, 'summary' => 'Resumen.', 'category' => $category, 'body' => 'Texto', 'published_at' => '2026-01-01'];
    $id = $this->postJson(PLATFORM.'/posts', $post('uno', 'Guías'))->assertCreated()->assertJsonPath('data.0.category', 'Guías')->json('id');
    // Escrita de otra manera es la misma
    $this->postJson(PLATFORM.'/posts', $post('dos', 'GUÍAS'))->assertCreated()->assertJsonPath('data.1.category', 'Guías');
    expect($names())->toBe(['Guías']);
    $this->putJson(PLATFORM."/posts/$id", $post('uno', 'Novedades'))->assertOk();
    expect($names())->toBe(['Guías', 'Novedades']);
    $this->getJson(LANDING.'/posts/uno')->assertOk()->assertJsonPath('data.category', 'Novedades');
    $this->deleteJson(PLATFORM."/posts/$id")->assertOk();
    expect($names())->toBe(['Guías']);
});
