<?php

declare(strict_types=1);

use App\Modules\Platform\Domain\Landing;
use App\Modules\Platform\Domain\SiteImage;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Questions\Domain\KindCatalog;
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
    $this->db->table('platform_landing')->update(['content_json' => null]);
    $this->db->table('platform_images')->delete();
    $this->enter = function (): void {
        $admin = new PlatformAdmin(['email' => Str::lower(Str::random(8)).'@nexoskill.test', 'full_name' => 'Equipo', 'password_hash' => 'clave-de-prueba']);
        $admin->save();
        $this->actingAs($admin, 'platform')->withSession([PlatformAdmin::STAMP => $admin->refresh()->stamp()]);
    };
    $this->content = ['title' => 'Bienvenidos', 'subtitle' => null, 'first_button' => 'Pedir', 'second_button' => 'Ver', 'notice' => 'Matrícula abierta', 'video_url' => null,
        'plans' => [], 'questions' => [], 'quotes' => [], 'form' => false, 'hidden' => ['try'], 'ready' => [],
        'contact_email' => 'hola@nexoskill.test', 'contact_phone' => null, 'whatsapp' => null];
});

it('cualquiera ve la portada y las instituciones activas que quieren aparecer', function (): void {
    [$shown, $hidden, $suspended] = [new World, new World, new World];
    $this->db->table('tenants')->where('id', $hidden->id['tenant'])->update(['listed' => false]);
    $this->db->table('tenants')->where('id', $suspended->id['tenant'])->update(['status' => 'SUSPENDED']);

    $data = $this->getJson(LANDING)->assertOk()->assertJsonPath('data.title', Landing::DEFAULT['title'])->json('data');
    expect($data['images'])->toBe([])->and($data['kinds'])->toBe(count(KindCatalog::codes()))->and($data['ready'])->toBe([]);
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
    $this->postJson(LANDING_ADMIN.'/images/tour')->assertUnauthorized();
    $this->putJson(LANDING_ADMIN.'/images/tour')->assertUnauthorized();
    $this->deleteJson(LANDING_ADMIN.'/images/tour')->assertUnauthorized();
    $this->putJson('http://nexoskill.test/api/v1/platform/landing', $this->content)->assertNotFound();

    ($this->enter)();
    $this->putJson(LANDING_ADMIN, [...$this->content, 'otra' => 'cosa'])->assertOk();
    $this->getJson(LANDING)->assertJsonPath('data.title', 'Bienvenidos')->assertJsonPath('data.subtitle', null)
        ->assertJsonPath('data.hidden', ['try'])->assertJsonMissingPath('data.otra');
});

it('planes, preguntas y opiniones aparecen solo si el equipo los escribe', function (): void {
    $this->getJson(LANDING)->assertJsonPath('data.plans', [])->assertJsonPath('data.quotes', [])->assertJsonPath('data.form', true);
    ($this->enter)();
    $this->putJson(LANDING_ADMIN, [...$this->content, 'form' => true, 'plans' => [['title' => 'Básico', 'price' => 'S/ 99 al mes', 'yearly' => 'S/ 990 al año', 'otra' => 'x']], 'questions' => [['title' => '¿Hay prueba?', 'text' => 'Sí.']]])->assertOk();
    $this->getJson(LANDING)->assertJsonPath('data.plans.0.title', 'Básico')->assertJsonPath('data.plans.0.price', 'S/ 99 al mes')->assertJsonPath('data.plans.0.yearly', 'S/ 990 al año')->assertJsonPath('data.plans.0.featured', false)->assertJsonPath('data.plans.0.text', null)->assertJsonMissingPath('data.plans.0.otra')->assertJsonPath('data.questions.0.text', 'Sí.')->assertJsonPath('data.form', true);
});

it('explica qué falta', function (array $changes, string $field): void {
    ($this->enter)();
    $this->putJson(LANDING_ADMIN, [...$this->content, ...$changes])->assertJsonValidationErrorFor($field);
})->with([
    'sin título' => [['title' => ''], 'title'],
    'correo' => [['contact_email' => 'x'], 'contact_email'],
    'teléfono' => [['contact_phone' => 'javascript:1'], 'contact_phone'],
    'WhatsApp' => [['whatsapp' => 'hola'], 'whatsapp'],
    'botón sin texto' => [['first_button' => ''], 'first_button'],
    'video de otro sitio' => [['video_url' => 'https://otro.test/v/1'], 'video_url'],
    'función que no existe' => [['ready' => ['magia']], 'ready.0'],
    'parte que no existe' => [['hidden' => ['cabecera']], 'hidden.0'],
    'plan sin precio' => [['plans' => [['title' => 'Básico', 'price' => '']]], 'plans.0.price'],
    'opinión sin autor' => [['quotes' => [['title' => '', 'text' => 'Muy bien']]], 'quotes.0.title'],
    'muchos planes' => [['plans' => array_fill(0, 5, ['title' => 'a', 'price' => 'b'])], 'plans'],
]);

it('cada imagen se rehace, se reemplaza, se encuadra y vuelve a la inicial', function (): void {
    $disk = Storage::disk(config()->string('filesystems.files_disk'));
    $this->get(LANDING.'/images/company')->assertNotFound();
    $this->get(LANDING.'/images/otra')->assertNotFound();
    ($this->enter)();
    $box = LANDING_ADMIN.'/images/company';

    $this->putJson($box, ['alt' => 'Un taller', 'x' => 1, 'y' => 1])->assertNotFound();
    $this->postJson($box, ['image' => UploadedFile::fake()->createWithContent('x.png', '<svg onload=alert(1)>')])->assertJsonValidationErrorFor('image');
    $first = $this->postJson($box, ['image' => UploadedFile::fake()->image('x.png', 2400, 1200)])->assertOk()->json('data.images.company.url');
    $this->get('http://nexoskill.test'.$first)->assertOk()->assertHeader('Content-Type', 'image/webp');
    $this->putJson($box, ['alt' => 'Un taller', 'x' => 101, 'y' => 1])->assertJsonValidationErrorFor('x');
    $this->putJson($box, ['alt' => 'Un taller', 'x' => 20, 'y' => 80])->assertOk()
        ->assertJsonPath('data.images.company', ['url' => $first, 'alt' => 'Un taller', 'x' => 20, 'y' => 80]);

    // La nueva es otra foto: ni la descripción ni el encuadre de la anterior le sirven, y la anterior ya no ocupa sitio
    $second = $this->postJson($box, ['image' => UploadedFile::fake()->image('y.jpg', 20, 20)])->assertOk()->json('data.images.company');
    expect($second['url'])->not->toBe($first)->and([$second['alt'], $second['x']])->toBe(['', 50])->and($disk->allFiles())->toHaveCount(1);
    $this->putJson(LANDING_ADMIN, $this->content)->assertJsonPath('data.images.company.url', $second['url']);
    $this->deleteJson($box)->assertOk()->assertJsonMissingPath('data.images.company');
    expect($disk->allFiles())->toBe([])->and(SiteImage::BOXES)->toHaveCount(7);
});
