<?php

declare(strict_types=1);

use Illuminate\Http\Client\Factory;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Sleep;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake('files');
    config(['filesystems.files_disk' => 'files', 'services.free_images.agent' => 'Prueba/1.0 (https://ejemplo.test)', 'services.free_images.openverse_id' => '', 'services.free_images.openverse_secret' => '']);
    Cache::flush();
    Sleep::fake();
    $this->school = new School($this);
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('COORDINATOR', 'direccion@ejemplo.test');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->rows = fn () => School::db()->table('file_annotations')->where('tenant_id', $this->school->tenant);
});

function photoBytes(): string
{
    $image = imagecreatetruecolor(1280, 800);
    ob_start();
    imagejpeg($image);

    return (string) ob_get_clean();
}

/** @param array<string, string> $over */
function commonsFile(string $title, array $over = []): array
{
    return ['title' => "File:$title.jpg", 'index' => 1, 'imageinfo' => [[
        'width' => 1280, 'height' => 800, 'mime' => 'image/jpeg', 'thumburl' => 'https://thumb.wikimedia.org/'.rawurlencode($title).'.jpg', 'descriptionurl' => 'https://commons.wikimedia.org/wiki/File:'.rawurlencode($title),
        'extmetadata' => array_map(fn (string $v): array => ['value' => $v], ['Artist' => '<a href="//x">Ana <b>Ruiz</b></a>', 'License' => 'cc-by-sa-4.0', 'LicenseUrl' => 'https://creativecommons.org/licenses/by-sa/4.0', 'Restrictions' => '', 'Categories' => 'Volcanoes', ...$over]),
    ]]];
}

function commonsAnswers(array ...$pages): void
{
    Http::fake([
        'commons.wikimedia.org/*' => fn ($request) => Http::response(['query' => ['pages' => isset($request->data()['titles']) ? array_values(array_filter($pages, fn (array $p): bool => $p['title'] === $request->data()['titles'])) : $pages], 'continue' => ['gsroffset' => 24]]),
        'thumb.wikimedia.org/*' => Http::response(photoBytes(), 200, ['Content-Type' => 'image/jpeg']),
        '*' => Http::response('', 500),
    ]);
}

it('busca solo imágenes que un servicio pagado puede usar, y nada para adultos', function (): void {
    commonsAnswers(
        commonsFile('Volcán Misti'), commonsFile('Sin uso comercial', ['License' => 'cc-by-nc-4.0']), commonsFile('Sin cambios', ['License' => 'cc-by-nd-3.0']), commonsFile('Con marca', ['Restrictions' => 'trademarked']),
        commonsFile('Sin licencia', ['License' => '']), commonsFile('Otra', ['Categories' => 'Nude women|Beaches']), commonsFile('Dominio', ['License' => 'pd', 'Artist' => '']),
    );
    $found = $this->school->call('GET', '/images/free?q=Volcán: "Misti"')->assertOk()->json();
    expect(array_column($found['data'], 'title'))->toBe(['Volcán Misti', 'Dominio'])
        ->and($found['data'][0])->toMatchArray(['author' => 'Ana Ruiz', 'license' => 'CC_BY_SA', 'license_url' => 'https://creativecommons.org/licenses/by-sa/4.0', 'ratio' => 1.6])
        ->and($found['data'][1])->toMatchArray(['author' => 'Autor no indicado', 'license' => 'PUBLIC'])
        ->and($found['meta'])->toBe(['page' => 1, 'more' => true])
        // La dirección del banco no sale al navegador
        ->and($found['data'][0])->not->toHaveKeys(['preview', 'ref']);

    // La misma búsqueda no vuelve a salir en un día, y al banco solo le llegan las palabras
    $this->school->call('GET', '/images/free?q=volcán:  "misti"')->assertOk();
    Http::assertSentCount(1);
    Http::assertSent(fn ($r): bool => $r->data()['gsrsearch'] === 'filetype:bitmap|drawing volcán misti' && ! $r->hasHeader('Cookie') && ! $r->hasHeader('Referer'));

    $this->school->call('GET', Str::after($found['data'][0]['url'], '/api/v1'))->assertOk()->assertHeader('content-type', 'image/webp');
});

it('la elegida se copia con su autor, su licencia y su fuente, una sola vez', function (): void {
    commonsAnswers(commonsFile('Misti'));
    $key = $this->school->call('GET', '/images/free?q=misti')->json('data.0.key');
    $this->school->call('POST', "/images/free/$key", ['alt' => ''])->assertJsonValidationErrorFor('alt');
    $image = $this->school->call('POST', "/images/free/$key", ['alt' => 'Un volcán nevado'])->assertCreated()->json('data');
    expect($image)->toMatchArray(['alt' => 'Un volcán nevado', 'author' => 'Ana Ruiz', 'license' => 'CC_BY_SA', 'source' => 'https://commons.wikimedia.org/wiki/File:Misti', 'free' => true])
        ->and($this->school->call('POST', "/images/free/$key", ['alt' => 'Otra vez'])->json('data.id'))->toBe($image['id'])
        ->and(($this->rows)()->count())->toBe(1);

    // A quién se debe no se cambia ni se borra; qué se ve, sí
    $this->school->call('PUT', "/images/{$image['id']}", ['alt' => 'El Misti', 'author' => 'Yo', 'license' => 'OWN'])->assertOk()->assertJsonPath('data.author', 'Ana Ruiz')->assertJsonPath('data.alt', 'El Misti');
    // Su recorte tampoco pierde al autor
    $cut = $this->school->call('POST', '/images', ['file' => UploadedFile::fake()->image('r.png', 800, 450), 'alt' => 'El Misti', 'author' => 'Yo', 'license' => 'CC0', 'source' => $image['source']])->assertCreated()->json('data');
    expect($cut)->toMatchArray(['author' => 'Ana Ruiz', 'license' => 'CC_BY_SA', 'free' => true]);
});

it('si la licencia cambió desde la búsqueda, no se copia', function (): void {
    commonsAnswers(commonsFile('Misti'));
    $key = $this->school->call('GET', '/images/free?q=misti')->json('data.0.key');
    Http::swap(new Factory);
    commonsAnswers(commonsFile('Misti', ['License' => 'cc-by-nc-4.0']));
    $this->school->call('POST', "/images/free/$key", ['alt' => 'Un volcán'])->assertJsonValidationErrorFor('image');
    expect(($this->rows)()->count())->toBe(0);
});

it('solo pide la imagen a las direcciones del banco', function (): void {
    $page = commonsFile('Misti');
    $page['imageinfo'][0]['thumburl'] = 'http://169.254.169.254/latest/meta-data';
    commonsAnswers($page);
    $key = $this->school->call('GET', '/images/free?q=misti')->json('data.0.key');
    $this->school->call('GET', "/images/free/$key")->assertStatus(502);
    $this->school->call('POST', "/images/free/$key", ['alt' => 'x'])->assertJsonValidationErrorFor('image');
    Http::assertNotSent(fn ($r): bool => str_contains($r->url(), '169.254'));
});

it('si el banco no responde lo dice, y no lo recuerda como vacío', function (): void {
    Http::fake(['*' => Http::response(['error' => ['code' => 'cirrussearch-too-busy-error']])]);
    $this->school->call('GET', '/images/free?q=misti')->assertJsonValidationErrorFor('q');
    Http::swap(new Factory);
    commonsAnswers(commonsFile('Misti'));
    $this->school->call('GET', '/images/free?q=misti')->assertJsonCount(1, 'data');
});

it('Openverse se usa solo con su llave, y deja fuera lo que marca como delicado', function (): void {
    config(['services.free_images.openverse_id' => 'id', 'services.free_images.openverse_secret' => 'secreto']);
    $one = fn (int $n, array $over = []): array => ['id' => "00000000-0000-4000-8000-00000000000$n", 'title' => "Foto $n", 'creator' => 'Luis', 'license' => 'by', 'license_url' => 'https://creativecommons.org/licenses/by/2.0/', 'foreign_landing_url' => "https://ejemplo.test/$n", 'mature' => false, 'unstable__sensitivity' => [], 'width' => 1000, 'height' => 500, ...$over];
    Http::fake([
        'api.openverse.org/v1/auth_tokens/*' => Http::response(['access_token' => 'pase', 'expires_in' => 36000]),
        'api.openverse.org/v1/images/?*' => Http::response(['results' => [$one(1), $one(2, ['mature' => true]), $one(3, ['unstable__sensitivity' => ['user_reported_sensitive']]), $one(4, ['license' => 'by-nc'])], 'page_count' => 1]),
        'commons.wikimedia.org/*' => Http::response('', 503),
    ]);
    $found = $this->school->call('GET', '/images/free?q=puente')->assertOk()->json('data');
    expect(array_column($found, 'title'))->toBe(['Foto 1'])->and($found[0]['license'])->toBe('CC_BY');
    Http::assertSent(fn ($r): bool => str_contains($r->url(), '/images/?') && $r->hasHeader('Authorization', 'Bearer pase') && $r['mature'] === 'false');
});

it('por un reclamo, la administración la retira de todos los cursos', function (): void {
    commonsAnswers(commonsFile('Misti'));
    $key = $this->school->call('GET', '/images/free?q=misti')->json('data.0.key');
    $image = $this->school->call('POST', "/images/free/$key", ['alt' => 'El Misti'])->json('data');
    // Una copia dentro de un texto
    $copy = $this->school->call('POST', "/text-files/copy/{$image['id']}")->assertSuccessful()->json('data.id');
    $content = function (string $id): string {
        $file = School::db()->table('files')->where('id', $id)->sole();

        return (string) Storage::disk($file->disk)->get($file->path);
    };
    $before = $content($image['id']);
    expect($content($copy))->toBe($before);
    $this->school->call('POST', "/images/{$image['id']}/withdrawal")->assertForbidden();

    $this->school->signIn('direccion@ejemplo.test')->assertOk();
    $this->school->call('POST', "/images/{$image['id']}/withdrawal")->assertNoContent();
    expect($content($image['id']))->not->toBe($before)->and($content($copy))->toBe($content($image['id']))
        ->and(getimagesizefromstring($content($copy))['mime'])->toBe('image/webp')
        ->and($this->school->call('GET', '/images')->json('meta.total'))->toBe(0)
        ->and(School::db()->table('audit_events')->where('tenant_id', $this->school->tenant)->where('action', 'image.withdrawn')->value('changes_json'))->toContain('El Misti');
    $this->school->call('POST', "/images/{$image['id']}/withdrawal")->assertNotFound();
});

it('un dibujo de NexoSkill entra una sola vez y no llena la biblioteca', function (): void {
    $send = fn () => $this->school->call('POST', '/images', ['file' => UploadedFile::fake()->image('d.png', 600, 600), 'alt' => 'Manzana', 'author' => 'NexoSkill', 'license' => 'OWN', 'source' => 'dibujo:apple'])->assertCreated()->json('data');
    expect($send()['id'])->toBe($send()['id'])->and($this->school->call('GET', '/images')->json('meta.total'))->toBe(0);
});

it('sin decirle a Wikimedia quién consulta, no se ofrece', function (): void {
    expect($this->school->call('GET', '/images/free/open')->json('data.open'))->toBeTrue();
    config(['services.free_images.agent' => '']);
    expect($this->school->call('GET', '/images/free/open')->json('data.open'))->toBeFalse();
    $this->school->call('GET', '/images/free?q=misti')->assertJsonValidationErrorFor('q');
});

it('el banco libre no es para alumnos', function (): void {
    $this->school->person('STUDENT', 'alumno@ejemplo.test');
    $this->school->signIn('alumno@ejemplo.test')->assertOk();
    $this->school->call('GET', '/images/free?q=misti')->assertForbidden();
});
