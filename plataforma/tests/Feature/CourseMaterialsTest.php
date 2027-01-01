<?php

declare(strict_types=1);

use Illuminate\Http\Client\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    Storage::fake('local');
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'CENTER']);
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'ajeno' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->names = fn (): array => array_column($this->school->call('GET', '/course-categories')->assertOk()->json('data'), 'name');
    $this->open = function (string $title, array $more = []): array {
        $made = $this->school->call('POST', '/courses', ['title' => $title, ...$more])->assertCreated()->json('data');

        return [$made['id'], $made['sections'][0]['id']];
    };
    $this->jpg = function (): string {
        $image = imagecreatetruecolor(40, 20);
        ob_start();
        imagejpeg($image);

        return (string) ob_get_clean();
    };
});

it('las categorías se crean al escribirlas, y cambiarles el nombre lo cambia en sus cursos y para el alumno', function (): void {
    ($this->as)('docente');
    [$course, $section] = ($this->open)('Costura', ['category' => 'Moda']);
    ($this->open)('Bordado', ['category' => 'moda']);
    $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'TEXT', 'title' => 'Uno', 'text' => 'x'])->assertCreated();
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana]])->assertOk();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    $this->school->call('GET', '/courses')->assertJsonPath('categories', ['Moda']);
    // El docente las elige; las administra la institución
    $moda = $this->school->call('GET', '/course-categories')->assertOk()->json('data.0.id');
    $this->school->call('PUT', "/course-categories/$moda", ['name' => 'Mía'])->assertForbidden();
    $this->school->call('DELETE', "/course-categories/$moda")->assertForbidden();

    ($this->as)('admin');
    [$moda] = $this->school->call('GET', '/course-categories')->assertJsonPath('data.0.courses', 2)->json('data');
    $arte = $this->school->call('POST', '/course-categories', ['name' => ' Arte  y  color ', 'drawing' => 'flor'])->assertOk()->assertJsonPath('data.1.name', 'Arte y color')->json('data.1.id');
    $this->school->call('POST', '/course-categories', ['name' => 'MODA'])->assertJsonValidationErrorFor('name');
    $this->school->call('POST', '/course-categories', ['name' => 'Otra', 'drawing' => '../x'])->assertJsonValidationErrorFor('drawing');
    $this->school->call('PUT', "/course-categories/{$moda['id']}", ['name' => 'Confección', 'drawing' => null])->assertOk();
    $this->school->call('PUT', '/course-categories/order', ['ids' => [$arte, $moda['id']]])->assertOk();
    expect(($this->names)())->toBe(['Arte y color', 'Confección']);
    $this->school->call('GET', "/courses/$course")->assertJsonPath('data.category', 'Confección')->assertJsonPath('data.has_changes', false);
    ($this->as)('ana');
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data.0.category', 'Confección');
    $this->school->call('GET', '/course-categories')->assertForbidden();

    ($this->as)('admin');
    // La que tiene cursos se une con otra o se vacía primero
    $this->school->call('DELETE', "/course-categories/{$moda['id']}")->assertJsonValidationErrorFor('name');
    School::asSystem(fn ($db) => $db->table('courses')->where('tenant_id', $this->school->tenant)->update(['category' => null]));
    $this->school->call('DELETE', "/course-categories/{$moda['id']}")->assertOk()->assertJsonCount(1, 'data');
    // Las de otra institución no existen aquí
    $other = new School($this);
    $other->person('COORDINATOR', 'admin@ejemplo.test');
    $other->signIn('admin@ejemplo.test')->assertOk();
    $other->call('GET', '/course-categories')->assertOk()->assertJsonCount(0, 'data');
    $other->call('PUT', "/course-categories/$arte", ['name' => 'Mía'])->assertNotFound();
    $other->call('DELETE', "/course-categories/$arte")->assertNotFound();
});

it('un enlace muestra el título y la imagen de su sitio, copiada aquí, y siguen en la copia del curso', function (): void {
    ($this->as)('docente');
    [$course, $section] = ($this->open)('Álgebra');
    Http::fake([
        'https://sitio.test/viejo' => Http::response('', 301, ['Location' => '/nuevo']),
        'https://sitio.test/nuevo' => Http::response('<html><head><title>Otro</title><meta property="og:title" content="Gu&iacute;a de  señales"><meta property="og:image" content="//fotos.test/a.jpg"></head></html>', 200, ['Content-Type' => 'text/html; charset=utf-8']),
        'https://fotos.test/a.jpg' => Http::response(($this->jpg)(), 200, ['Content-Type' => 'image/jpeg']),
        'https://simple.test/' => Http::response('<title>Solo t&iacute;tulo</title>', 200, ['Content-Type' => 'text/html']),
        'https://dentro.test/' => Http::response('', 302, ['Location' => 'https://127.0.0.1/admin']),
        'https://roto.test/' => Http::response('x', 500),
    ]);
    $ask = fn (string $url) => $this->school->call('POST', "/courses/$course/link-preview", ['url' => $url]);
    $preview = $ask('https://sitio.test/viejo')->assertOk()->assertJsonPath('data.title', 'Guía de señales')->json('data');
    $this->school->call('GET', "/text-files/{$preview['image']}")->assertOk()->assertHeader('Content-Type', 'image/webp');
    $ask('https://simple.test/')->assertJsonPath('data', ['title' => 'Solo título', 'image' => null, 'frames' => true]);
    // Nunca se llega a la red interna, tampoco por una redirección
    $ask('https://dentro.test/')->assertOk()->assertJsonPath('data', null);
    $ask('https://10.0.0.1/')->assertOk()->assertJsonPath('data', null);
    $ask('https://roto.test/')->assertJsonPath('data', null);
    $ask('http://sitio.test/nuevo')->assertJsonValidationErrorFor('url');
    Http::assertNotSent(fn (Request $r): bool => str_contains($r->url(), '127.0.0.1') || str_contains($r->url(), '10.0.0.1'));

    $link = ['section_id' => $section, 'type' => 'LINK', 'title' => 'Señales', 'url' => 'https://sitio.test/nuevo'];
    $this->school->call('POST', "/courses/$course/items", [...$link, 'preview' => $preview])->assertCreated()->assertJsonPath('data.sections.0.items.0.preview.image', $preview['image']);
    // Una imagen que no es de un texto de aquí no se acepta
    $this->school->call('POST', "/courses/$course/items", [...$link, 'preview' => ['title' => 'X', 'image' => $this->school->picture($this->docente)]])->assertCreated()->assertJsonPath('data.sections.0.items.1.preview.title', 'X')->assertJsonPath('data.sections.0.items.1.preview.image', null);
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana]])->assertOk();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    $copy = $this->school->call('POST', "/courses/$course/copy", ['title' => 'Copia'])->assertCreated();
    expect($copy->json('data.sections.0.items.0.preview'))->toEqual($preview);
    ($this->as)('ana');
    $item = $this->school->call('GET', "/learn/courses/$course")->json('data.sections.0.items.0.id');
    $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk()->assertJsonPath('data.content.preview.title', 'Guía de señales')->assertJsonPath('data.content.preview.image', $preview['image']);
});

it('lo pegado de Google Docs trae sus imágenes, y de ningún otro sitio', function (): void {
    ($this->as)('ana');
    Http::fake(['https://lh7-rt.googleusercontent.com/*' => Http::sequence()->push(($this->jpg)(), 200, ['Content-Type' => 'image/jpeg'])->push('<html>', 200)]);
    $url = 'https://lh7-rt.googleusercontent.com/docsz/abc?key=1';
    // El nombre lo resuelve internet: la prueba no sale
    $sent = $this->school->call('POST', '/text-files/bring', ['url' => $url]);
    expect($sent->status())->toBeIn([201, 422]);
    foreach (['https://malo.test/a.jpg', 'https://googleusercontent.com.malo.test/a.jpg', 'http://lh3.googleusercontent.com/a', 'https://malo.test/.googleusercontent.com/a'] as $bad) {
        $this->school->call('POST', '/text-files/bring', ['url' => $bad])->assertJsonValidationErrorFor('url');
    }
});

it('un Word se lee en la página, solo con el enlace de cada persona', function (): void {
    ($this->as)('docente');
    [$course, $section] = ($this->open)('Álgebra');
    $path = (string) tempnam(sys_get_temp_dir(), 'docx');
    $zip = new ZipArchive;
    $zip->open($path, ZipArchive::OVERWRITE);
    $zip->addFromString('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    $zip->addFromString('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>');
    $zip->addFromString('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Reglamento</w:t></w:r></w:p></w:body></w:document>');
    $zip->close();
    $file = $this->school->call('POST', '/files', ['kind' => 'document', 'file' => UploadedFile::fake()->createWithContent('Reglas.docx', (string) file_get_contents($path))])->assertCreated()->json('data.id');
    unlink($path);
    School::db()->table('files')->where('id', $file)->update(['scan_status' => 'CLEAN']);
    $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'DOCUMENT', 'title' => 'Reglas', 'file_id' => $file, 'download' => false])->assertCreated();
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana, $this->beto]])->assertOk();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    ($this->as)('ana');
    $item = $this->school->call('GET', "/learn/courses/$course")->json('data.sections.0.items.0.id');
    $shown = $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk()->json('data.content.file');
    expect($shown['url'])->not->toBeNull()->and($shown)->not->toHaveKey('view');
    $read = str_replace('/api/v1', '', $shown['read']);
    $this->school->call('GET', $read)->assertOk()->assertJsonPath('data', ['chapters' => [['title' => '', 'body' => '**Reglamento**']], 'images' => 0]);
    $this->school->call('GET', "/files/$file/text?person={$this->ana}")->assertForbidden();
    ($this->as)('beto');
    $this->school->call('GET', $read)->assertForbidden();
});

it('el buscador del alumno encuentra a sus docentes y compañeros, y a nadie más', function (): void {
    ($this->as)('docente');
    [$course, $section] = ($this->open)('Álgebra');
    $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'TEXT', 'title' => 'Uno', 'text' => 'x'])->assertCreated();
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana, $this->beto]])->assertOk();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    ($this->as)('ana');
    $this->school->call('GET', '/learn/people?q=bet')->assertOk()->assertJsonPath('data', [['name' => 'Beto Prueba', 'teacher' => false, 'course' => 'Álgebra', 'course_id' => $course]]);
    $this->school->call('GET', '/learn/people?q=dócente')->assertJsonPath('data.0.teacher', true);
    $all = $this->school->call('GET', '/learn/people?q=prueba')->assertJsonCount(2, 'data');
    expect($all->getContent())->not->toContain('Ajeno')->not->toContain('@ejemplo.test')->not->toContain($this->beto);
    $this->school->call('GET', '/learn/people?q=b')->assertJsonValidationErrorFor('q');
    ($this->as)('ajeno');
    $this->school->call('GET', '/learn/people?q=prueba')->assertJsonCount(0, 'data');
    ($this->as)('docente');
    $this->school->call('GET', '/learn/people?q=prueba')->assertForbidden();
});

it('una página y un archivo se muestran como lo elige el docente, y sin elegir quedan en la página', function (): void {
    ($this->as)('docente');
    [$course, $section] = ($this->open)('Costura');
    $file = $this->school->call('POST', '/files', ['kind' => 'document', 'file' => UploadedFile::fake()->createWithContent('guia.txt', 'Una guía.')])->assertCreated()->json('data.id');
    School::db()->table('files')->where('id', $file)->update(['scan_status' => 'CLEAN', 'mime_type' => 'application/pdf']);
    $add = fn (array $item) => $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'title' => 'X', ...$item]);
    $add(['type' => 'TEXT', 'text' => 'Uno'])->assertCreated();
    $add(['type' => 'TEXT', 'text' => 'Dos', 'show' => 'WINDOW'])->assertCreated();
    $add(['type' => 'TEXT', 'text' => 'Tres', 'show' => 'SAME'])->assertJsonValidationErrorFor('show');
    // De antes de que se pudiera elegir
    $old = $add(['type' => 'DOCUMENT', 'file_id' => $file])->assertCreated()->json('data.sections.0.items.2.id');
    School::db()->table('course_resources')->where('id', $old)->update(['content_json' => json_encode(['text' => null, 'download' => true])]);
    $items = $add(['type' => 'DOCUMENT', 'file_id' => $file, 'show' => 'TAB'])->assertCreated()->json('data.sections.0.items');
    expect(array_column($items, 'show'))->toBe(['PAGE', 'WINDOW', 'PAGE', 'TAB']);
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana]])->assertOk();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    ($this->as)('ana');
    foreach ($items as $item) {
        $this->school->call('GET', "/learn/courses/$course/items/{$item['id']}")->assertOk()->assertJsonPath('data.content.show', $item['show']);
    }
});
