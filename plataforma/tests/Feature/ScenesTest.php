<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

function scene(array $over = []): array
{
    return ['background' => 'meadow', 'image' => null, 'elements' => [
        ['key' => 'e0', 'type' => 'drawing', 'drawing' => 'cat', 'x' => 30, 'y' => 60.04, 'size' => 30, 'turn' => 0, 'role' => 'correct', 'to' => null],
        ['key' => 'e1', 'type' => 'text', 'text' => ' Gato ', 'color' => 'blue', 'plate' => true, 'x' => 70, 'y' => 50, 'size' => 9, 'turn' => -5, 'role' => 'decor'],
    ], ...$over];
}

/** Una foto, como la envía la página: con más de lo que se guarda. */
function scenePhoto(string $id): array
{
    return ['id' => $id, 'ratio' => 1.5, 'url' => 'https://ejemplo.test/x', 'alt' => 'x', 'author' => 'Otro'];
}

beforeEach(function (): void {
    Storage::fake('files');
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->picture = $this->school->picture($this->teacher);
    Storage::disk('files')->put($this->picture, 'x');
    $this->as = fn (string $email) => $this->school->call('DELETE', '/session') && $this->school->signIn($email)->assertOk();
    ($this->as)('docente@ejemplo.test');
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Animales'])->json('data');
    $this->path = "/courses/{$this->course['id']}";
    $this->school->call('POST', "{$this->path}/participants", ['student_ids' => [$this->ana]])->assertOk();
    $this->slides = fn (array $slides): TestResponse => $this->school->call('POST', "{$this->path}/items",
        ['section_id' => $this->course['sections'][0]['id'], 'type' => 'SLIDES', 'title' => 'Mira', 'slides' => $slides]);
    $this->stored = fn (string $table, string $column) => (string) School::db()->table($table)->where('tenant_id', $this->school->tenant)->whereNotNull($column)->value($column);
});

it('la portada llega al alumno al publicar, y quitarla vuelve a la de siempre', function (): void {
    School::changesWait();
    $cover = scene(['image' => scenePhoto($this->picture)]);
    $this->school->call('PUT', "{$this->path}/cover", ['cover' => $cover])->assertOk()
        ->assertJsonPath('data.has_changes', true)->assertJsonPath('data.cover.elements.1.text', 'Gato')
        ->assertJsonPath('data.cover.image.author', 'Rosa Quispe')->assertJsonMissingPath('data.cover.elements.0.role');
    expect($this->school->call('GET', '/courses')->json('data.0.cover.image.url'))->toBeString();
    // Se guarda cuál es la foto, no su enlace, que vence
    expect(($this->stored)('courses', 'cover'))->not->toContain('url')->not->toContain('role');
    $this->school->call('POST', "{$this->path}/publish")->assertOk();
    expect(($this->stored)('course_versions', 'snapshot'))->not->toContain('"url"');

    ($this->as)('ana@ejemplo.test');
    $seen = $this->school->call('GET', '/learn/courses')->assertOk()->json('data.0.cover');
    expect($seen['elements'][0])->toEqual(['type' => 'drawing', 'drawing' => 'cat', 'x' => 30, 'y' => 60, 'size' => 30, 'turn' => 0]);
    $this->school->call('GET', explode('/api/v1', $seen['image']['url'])[1])->assertOk();

    ($this->as)('docente@ejemplo.test');
    $this->school->call('PUT', "{$this->path}/cover", ['cover' => null])->assertOk()->assertJsonPath('data.cover', null);
    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data.0.cover.background', 'meadow');
});

it('las láminas se ven en orden, con su texto, y verlas las completa', function (): void {
    $made = ($this->slides)([scene() + ['text' => ' El gato maúlla. '], scene(['background' => 'white', 'elements' => [], 'image' => scenePhoto($this->picture)])])
        ->assertCreated()->assertJsonPath('data.sections.0.items.0.slides.0.text', 'El gato maúlla.')
        ->assertJsonPath('data.sections.0.items.0.slides.1.image.alt', 'Un corazón');
    $id = $made->json('data.sections.0.items.0.id');
    expect(($this->stored)('course_resources', 'content_json'))->not->toContain('url')->not->toContain('role');
    $this->school->call('POST', "{$this->path}/publish")->assertOk();

    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', "/learn{$this->path}/items/$id")->assertOk()->assertJsonPath('data.done', true)
        ->assertJsonCount(2, 'data.content.slides')->assertJsonPath('data.content.slides.1.text', null)
        ->assertJsonPath('data.content.slides.1.image.author', 'Rosa Quispe');
});

it('dice en qué lámina está el problema', function (Closure $slides, string $field): void {
    ($this->slides)($slides($this))->assertUnprocessable()->assertJsonValidationErrorFor($field);
})->with([
    'ninguna' => [fn () => [], 'slides'],
    'demasiadas' => [fn () => array_fill(0, 31, scene()), 'slides'],
    'vacía' => [fn () => [scene(), scene(['elements' => []])], 'slides.1.elements'],
    'sin fondo' => [fn () => [scene(['background' => '../x'])], 'slides.0.background'],
    'un texto vacío' => [fn () => [scene(['elements' => [['type' => 'text', 'text' => '', 'x' => 1, 'y' => 1, 'size' => 9]]])], 'slides.0.elements.0.text'],
    'una foto que no está' => [fn () => [scene(), scene(['image' => scenePhoto('11111111-1111-4111-8111-111111111111')])], 'slides.1.image'],
    'un dibujo de ejemplo' => [fn () => [scene(['image' => scenePhoto('00000000-0000-0000-0000-000000000001')])], 'slides.0.image'],
    'la foto de otra institución' => [fn ($test) => [scene(['image' => scenePhoto(($other = new School($test))->picture($other->person('TEACHER')))])], 'slides.0.image'],
    'texto muy largo' => [fn () => [scene() + ['text' => str_repeat('a', 601)]], 'slides.0.text'],
    'algo que no es una lámina' => [fn () => ['x'], 'slides.0'],
]);

it('una foto que está en un curso no se borra', function (string $where): void {
    School::changesWait();
    $photo = scene(['image' => scenePhoto($this->picture)]);
    if ($where === 'portada') {
        $this->school->call('PUT', "{$this->path}/cover", ['cover' => $photo])->assertOk();
    } else {
        $item = ($this->slides)([$photo])->assertCreated()->json('data.sections.0.items.0.id');
    }
    if ($where === 'publicada') {
        $this->school->call('POST', "{$this->path}/publish")->assertOk();
        $this->school->call('DELETE', "/items/$item")->assertOk();
    }
    $this->school->call('DELETE', "/images/{$this->picture}")->assertJsonValidationErrorFor('image');
})->with(['portada', 'lámina', 'publicada']);

it('solo quien edita el curso cambia su portada', function (): void {
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    foreach (['otro@ejemplo.test', 'ana@ejemplo.test'] as $email) {
        ($this->as)($email);
        $this->school->call('PUT', "{$this->path}/cover", ['cover' => scene()])->assertForbidden();
    }
    ($this->as)('docente@ejemplo.test');
    $this->school->call('PUT', "{$this->path}/cover", [])->assertJsonValidationErrorFor('cover');
    $this->school->call('PUT', "{$this->path}/cover", ['cover' => scene(['elements' => []])])->assertJsonValidationErrorFor('cover.elements');
});

it('un curso de kinder puede llevar láminas', function (): void {
    ($this->slides)([scene()])->assertCreated();
    $this->school->call('PUT', $this->path, ['title' => 'Animales', 'level' => 'KINDER'])->assertOk();
    $this->school->call('POST', "{$this->path}/publish")->assertOk();
    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', "/learn{$this->path}")->assertJsonPath('data.sections.0.items.0.stars.of', 1);
});
