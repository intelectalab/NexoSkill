<?php

declare(strict_types=1);

use App\Modules\Platform\Domain\Landing;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\World;

const LANDING = 'http://nexoskill.test/api/v1/landing';
const LANDING_ADMIN = 'http://admin.nexoskill.test/api/v1/platform/landing';

beforeEach(function (): void {
    Storage::fake(config()->string('filesystems.files_disk'));
    $this->db = DB::connection('pgsql_platform');
    $this->db->table('platform_landing')->update(['content_json' => null, 'image_path' => null]);
    $this->enter = function (): void {
        $admin = new PlatformAdmin(['email' => Str::lower(Str::random(8)).'@nexoskill.test', 'full_name' => 'Equipo', 'password_hash' => 'clave-de-prueba']);
        $admin->save();
        $this->actingAs($admin, 'platform')->withSession([PlatformAdmin::STAMP => $admin->refresh()->stamp()]);
    };
    $this->content = ['title' => 'Bienvenidos', 'subtitle' => null, 'notice' => 'Matrícula abierta', 'features_title' => null,
        'features' => [['title' => 'Cursos', 'text' => null]], 'contact_email' => 'hola@nexoskill.test', 'contact_phone' => null];
});

it('cualquiera ve la portada y las instituciones activas que quieren aparecer', function (): void {
    [$shown, $hidden, $suspended] = [new World, new World, new World];
    $this->db->table('tenants')->where('id', $hidden->id['tenant'])->update(['listed' => false]);
    $this->db->table('tenants')->where('id', $suspended->id['tenant'])->update(['status' => 'SUSPENDED']);

    $data = $this->getJson(LANDING)->assertOk()->assertJsonPath('data.title', Landing::DEFAULT['title'])->assertJsonPath('data.image', null)->json('data');
    $listed = collect($data['institutions'])->keyBy('url');

    expect($listed->get("https://{$shown->slug}.nexoskill.test"))
        ->toBe(['name' => "Institución {$shown->slug}", 'url' => "https://{$shown->slug}.nexoskill.test", 'level' => 'SCHOOL', 'brand_color' => '#b0124a', 'logo' => null])
        ->and($listed->has("https://{$hidden->slug}.nexoskill.test"))->toBeFalse()
        ->and($listed->has("https://{$suspended->slug}.nexoskill.test"))->toBeFalse();
    // La que no aparece sigue abriendo con su dirección
    $this->getJson("http://nexoskill.test/{$hidden->slug}/api/v1/institution")->assertOk();
});

it('solo el equipo de NexoSkill la cambia', function (): void {
    $this->putJson(LANDING_ADMIN, $this->content)->assertUnauthorized();
    $this->postJson(LANDING_ADMIN.'/image')->assertUnauthorized();
    $this->deleteJson(LANDING_ADMIN.'/image')->assertUnauthorized();
    $this->putJson('http://nexoskill.test/api/v1/platform/landing', $this->content)->assertNotFound();

    ($this->enter)();
    $this->putJson(LANDING_ADMIN, [...$this->content, 'otra' => 'cosa'])->assertOk();
    $this->getJson(LANDING)->assertJsonPath('data.title', 'Bienvenidos')->assertJsonPath('data.subtitle', null)
        ->assertJsonPath('data.features.0.title', 'Cursos')->assertJsonMissingPath('data.otra');
    $this->putJson(LANDING_ADMIN, [...$this->content, 'features' => []])->assertOk()->assertJsonPath('data.features', []);
});

it('planes, preguntas y opiniones aparecen solo si el equipo los escribe', function (): void {
    $this->getJson(LANDING)->assertJsonPath('data.plans', [])->assertJsonPath('data.quotes', [])->assertJsonPath('data.form', false);
    ($this->enter)();
    $this->putJson(LANDING_ADMIN, [...$this->content, 'form' => true, 'plans' => [['title' => 'Básico', 'price' => 'S/ 99 al mes', 'otra' => 'x']], 'questions' => [['title' => '¿Hay prueba?', 'text' => 'Sí.']]])->assertOk();
    $this->getJson(LANDING)->assertJsonPath('data.plans.0.title', 'Básico')->assertJsonPath('data.plans.0.price', 'S/ 99 al mes')->assertJsonPath('data.plans.0.text', null)->assertJsonMissingPath('data.plans.0.otra')->assertJsonPath('data.questions.0.text', 'Sí.')->assertJsonPath('data.form', true);
});

it('explica qué falta', function (array $changes, string $field): void {
    ($this->enter)();
    $this->putJson(LANDING_ADMIN, [...$this->content, ...$changes])->assertJsonValidationErrorFor($field);
})->with([
    'sin título' => [['title' => ''], 'title'],
    'correo' => [['contact_email' => 'x'], 'contact_email'],
    'teléfono' => [['contact_phone' => 'javascript:1'], 'contact_phone'],
    'bloque sin título' => [['features' => [['title' => '', 'text' => 'x']]], 'features.0.title'],
    'plan sin precio' => [['plans' => [['title' => 'Básico', 'price' => '']]], 'plans.0.price'],
    'opinión sin autor' => [['quotes' => [['title' => '', 'text' => 'Muy bien']]], 'quotes.0.title'],
    'muchos bloques' => [['features' => array_fill(0, 7, ['title' => 'a', 'text' => 'b'])], 'features'],
]);

it('la imagen se rehace, se reemplaza y se quita', function (): void {
    $disk = Storage::disk(config()->string('filesystems.files_disk'));
    $this->get(LANDING.'/image')->assertNotFound();
    ($this->enter)();

    $this->postJson(LANDING_ADMIN.'/image', ['image' => UploadedFile::fake()->createWithContent('x.png', '<svg onload=alert(1)>')])->assertJsonValidationErrorFor('image');
    $first = $this->postJson(LANDING_ADMIN.'/image', ['image' => UploadedFile::fake()->image('x.png', 2400, 1200)])->assertOk()->json('data.image');
    $this->get('http://nexoskill.test'.$first)->assertOk()->assertHeader('Content-Type', 'image/webp');
    $second = $this->postJson(LANDING_ADMIN.'/image', ['image' => UploadedFile::fake()->image('y.jpg', 20, 20)])->assertOk()->json('data.image');

    // Guardar los textos no toca la imagen, y la anterior ya no ocupa sitio
    expect($second)->not->toBe($first)->and($disk->allFiles())->toHaveCount(1);
    $this->putJson(LANDING_ADMIN, $this->content)->assertJsonPath('data.image', $second);
    $this->deleteJson(LANDING_ADMIN.'/image')->assertOk()->assertJsonPath('data.image', null);
    expect($disk->allFiles())->toBe([]);
});
