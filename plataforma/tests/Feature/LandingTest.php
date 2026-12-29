<?php

declare(strict_types=1);

use App\Modules\Platform\Domain\Landing;
use App\Modules\Platform\Domain\SiteImage;
use App\Modules\Platform\Http\SiteController;
use App\Modules\Platform\Infrastructure\LandingData;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\SitePages;
use App\Modules\Platform\Infrastructure\TeamStore;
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
        app(TeamStore::class)->makeOwner($admin->id);
        $this->actingAs($admin, 'platform')->withSession([PlatformAdmin::STAMP => $admin->refresh()->stamp()]);
    };
    $this->content = ['title' => 'Bienvenidos', 'subtitle' => null, 'first_button' => 'Pedir', 'second_button' => 'Ver', 'notice' => 'Matrícula abierta', 'video_url' => null,
        'plans' => [], 'questions' => [], 'plan_questions' => [], 'quotes' => [], 'terms' => null, 'privacy' => null, 'form' => false, 'hidden' => ['try'], 'ready' => [],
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
    'pregunta de precios sin respuesta' => [['plan_questions' => [['title' => '¿Y?', 'text' => '']]], 'plan_questions.0.text'],
    'términos muy largos' => [['terms' => str_repeat('a', Landing::MAX_LEGAL + 1)], 'terms'],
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
        ->assertJsonPath('data.images.company', ['url' => $first, 'alt' => 'Un taller', 'x' => 20, 'y' => 80, 'author' => '', 'source_url' => '', 'license' => '']);
    // Una foto de otra persona lleva su nombre y de dónde salió
    $this->putJson($box, ['alt' => 'x', 'x' => 1, 'y' => 1, 'license' => 'CCBY'])->assertJsonValidationErrors(['author', 'source_url']);
    $this->putJson($box, ['alt' => 'x', 'x' => 1, 'y' => 1, 'license' => 'NC'])->assertJsonValidationErrorFor('license');
    $this->putJson($box, ['alt' => 'x', 'x' => 1, 'y' => 1, 'license' => 'CCBY', 'author' => 'Luz', 'source_url' => 'https://fotos.test/1'])->assertOk()->assertJsonPath('data.images.company.author', 'Luz');

    // La nueva es otra foto: ni la descripción ni el encuadre de la anterior le sirven, y la anterior ya no ocupa sitio
    $second = $this->postJson($box, ['image' => UploadedFile::fake()->image('y.jpg', 20, 20)])->assertOk()->json('data.images.company');
    expect($second['url'])->not->toBe($first)->and([$second['alt'], $second['x']])->toBe(['', 50])->and($disk->allFiles())->toHaveCount(1);
    $this->putJson(LANDING_ADMIN, $this->content)->assertJsonPath('data.images.company.url', $second['url']);
    $this->deleteJson($box)->assertOk()->assertJsonMissingPath('data.images.company');
    expect($disk->allFiles())->toBe([])->and(SiteImage::BOXES)->toHaveCount(9);
});

it('una página se comparte con su imagen, y sin ella con la general', function (): void {
    ($this->enter)();
    $page = fn (): array => app(SitePages::class)->find('/como-funciona', app(LandingData::class)->all());
    expect($page()['image'])->toBe(SitePages::SHARED);
    $all = $this->postJson(LANDING_ADMIN.'/images/share', ['image' => UploadedFile::fake()->image('x.png', 1200, 630)])->assertOk()->json('data.images.share.url');
    expect($page()['image'])->toBe($all);
    $own = $this->postJson(LANDING_ADMIN.'/images/share-como-funciona', ['image' => UploadedFile::fake()->image('y.png', 1200, 630)])->assertOk()->json('data.images.share-como-funciona.url');
    expect($page()['image'])->toBe($own);
    $this->get('http://nexoskill.test'.$own)->assertOk();
});

it('los créditos de IA salen en Precios solo si el servidor tiene IA', function (): void {
    config(['services.ai.key' => '']);
    $this->getJson(LANDING)->assertOk()->assertJsonPath('data.credits', null);
    config(['services.ai.key' => 'de-prueba']);
    $credits = $this->getJson(LANDING)->json('data.credits');
    expect($credits['packs'][0])->toHaveKeys(['credits', 'price', 'valid_months'])->and($credits['tariffs']['QUESTION'])->toBe(1);
});

it('cada página del sitio llega con su título, su descripción y sus datos', function (): void {
    $file = resource_path('site/index.html');
    $before = is_file($file) ? file_get_contents($file) : null;
    file_put_contents($file, '<head><title>Aula virtual</title></head><body><div id="root"></div></body>');
    try {
        ($this->enter)();
        $this->putJson(LANDING_ADMIN, [...$this->content, 'notice' => '</script><script>alert(1)</script>', 'title' => 'Tu <b>aula</b>'])->assertOk();
        $home = $this->get('http://nexoskill.test/')->assertOk()->assertHeader('X-Robots-Tag', 'all')->getContent();
        expect($home)->toContain('<title>NexoSkill: Tu &lt;b&gt;aula&lt;/b&gt;</title>')->toContain('id="site-data"')->not->toContain('<script>alert')->not->toContain('<b>aula');
        preg_match('~id="site-data">(.*?)</script>~s', (string) $home, $data);
        expect(json_decode($data[1], true)['notice'])->toBe('</script><script>alert(1)</script>');

        $page = $this->get('http://nexoskill.test/actividades')->assertOk()->getContent();
        expect($page)->toContain((string) count(KindCatalog::codes()))->not->toContain('{tipos}')->toContain('property="og:image" content="')->toContain('rel="canonical"');
        // Lo que no existe o no se ofrece todavía responde que no está
        foreach (['soluciones/bancos', 'precios', 'terminos', 'prueba', 'docentes', 'solicitar-demo', 'blog/no-hay'] as $closed) {
            $this->get("http://nexoskill.test/$closed")->assertNotFound()->assertHeader('X-Robots-Tag', 'noindex');
        }
        $this->putJson(LANDING_ADMIN, [...$this->content, 'form' => true, 'ready' => ['trial'], 'terms' => "Uno.\n\nDos."])->assertOk();
        foreach (['terminos', 'prueba', 'solicitar-demo', 'soluciones/colegios', 'estado', 'libro-de-reclamaciones'] as $open) {
            $this->get("http://nexoskill.test/$open")->assertOk();
        }
    } finally {
        $before === null ? unlink($file) : file_put_contents($file, $before);
    }
});

it('las direcciones del sitio son las mismas en el servidor web, en la interfaz y aquí', function (): void {
    $paths = array_keys(json_decode((string) file_get_contents(base_path('frontend/src/landing/pages.json')), true));
    foreach ($paths as $path) {
        expect(preg_match('~^/('.SiteController::PATHS.')?$~D', (string) $path))->toBe(1, (string) $path);
    }
    expect((string) file_get_contents(base_path('docker/prod/Caddyfile')))->toContain('^/('.SiteController::PATHS.')?/?$');
});

it('con el código de un certificado se llega a la institución que lo dio', function (): void {
    new World;
    $this->getJson(LANDING.'/certificates/aaaa-bbbb-cccc')->assertOk()->assertJsonPath('data.url', fn (string $url): bool => str_ends_with($url, '/certificado/AAAA-BBBB-CCCC'));
    $this->getJson(LANDING.'/certificates/ZZZZ-BBBB-CCCC')->assertNotFound()->assertJsonPath('message', fn (string $said): bool => str_starts_with($said, 'No hay ningún certificado'));
    $this->getJson(LANDING.'/certificates/otra-cosa')->assertNotFound();
});

it('cada tipo de actividad se prueba sin cuenta, y solo con su ejemplo', function (): void {
    foreach (KindCatalog::codes() as $kind) {
        $this->postJson(LANDING."/activities/$kind", ['seed' => 7])->assertOk()->assertJsonPath('data.kind', $kind);
    }
    $this->postJson(LANDING.'/activities/OTRA', ['seed' => 7])->assertNotFound();
    $this->postJson(LANDING.'/activities/'.KindCatalog::codes()[0], [])->assertJsonValidationErrorFor('seed');
});
