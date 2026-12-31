<?php

declare(strict_types=1);

use App\Modules\Files\Infrastructure\VirusScanner;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Support\School;

// No el archivo de prueba estándar: el antivirus de Windows lo bloquea en la carpeta compartida con Docker
const VIRUS = 'VIRUS-DE-PRUEBA-NEXOSKILL';

beforeEach(function (): void {
    Storage::fake('files');
    // Un antivirus de prueba que reconoce un texto marcado
    $this->app->instance(VirusScanner::class, new class implements VirusScanner
    {
        public function isClean(string $path): bool
        {
            return ! str_contains((string) file_get_contents($path), VIRUS);
        }
    });

    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->as = fn (string $email) => $this->school->call('DELETE', '/session') && $this->school->signIn($email)->assertOk();
    ($this->as)('docente@ejemplo.test');
});

/** Crea un curso con un elemento de cada tipo sin archivos y devuelve [curso, sección, elementos por título]. */
function courseWithItems(School $school, array $rules = [], bool $sequential = false): array
{
    $course = $school->call('POST', '/courses', ['title' => 'Matemática', 'sequential' => $sequential])->assertCreated()->json('data');
    $section = $course['sections'][0]['id'];
    $items = [
        'Bienvenida' => ['type' => 'LABEL', 'text' => 'Hola a todos'],
        'Lectura' => ['type' => 'TEXT', 'text' => "# Fracciones\n\nUna **fracción**…"],
        'Video' => ['type' => 'LINK', 'url' => 'https://www.youtube.com/watch?v=abc'],
        'Libro' => ['type' => 'BOOK', 'pages' => [['title' => 'Uno', 'body' => 'a'], ['title' => 'Dos', 'body' => 'b']]],
    ];
    foreach ($items as $title => $item) {
        $course = $school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $section, 'title' => $title, ...$item, 'rule' => $rules[$title] ?? []])->assertCreated()->json('data');
    }

    return [$course['id'], $section, collect($course['sections'][0]['items'])->pluck('id', 'title')->all()];
}

function uploadFile(School $school, string $content, string $name = 'guia.pdf', string $kind = 'document'): string
{
    return $school->call('POST', '/files', ['kind' => $kind, 'file' => UploadedFile::fake()->createWithContent($name, $content)])->assertCreated()->json('data.id');
}

it('un docente crea su curso y solo él y el administrador lo editan', function (): void {
    [$course] = courseWithItems($this->school);
    $this->school->person('TEACHER', 'otro@ejemplo.test');

    ($this->as)('otro@ejemplo.test');
    $this->school->call('GET', '/courses')->assertJsonPath('data', []);
    $this->school->call('GET', "/courses/$course")->assertForbidden();
    $this->school->call('POST', "/courses/$course/publish")->assertForbidden();
    $this->school->call('PUT', "/courses/$course/teachers", ['teacher_ids' => [$this->teacher]])->assertForbidden();

    $this->school->call('DELETE', '/session');
    $this->school->asAdmin()->call('GET', '/courses')->assertJsonPath('data.0.title', 'Matemática');
    (new School($this))->asAdmin()->call('GET', "/courses/$course")->assertNotFound();
});

it('el alumno no ve nada hasta que se publica, y no ve lo cambiado hasta que se publica otra vez', function (): void {
    School::changesWait();
    [$course, $section] = courseWithItems($this->school);
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana, $this->beto, $this->teacher]])->assertJsonPath('data.added', 2);

    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data', []);
    $this->school->call('GET', "/learn/courses/$course")->assertNotFound();

    ($this->as)('docente@ejemplo.test');
    $this->school->call('POST', "/courses/$course/publish")->assertJsonPath('data.version', 1);
    $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'LINK', 'title' => 'Borrador', 'url' => 'https://ejemplo.test']);
    $this->school->call('GET', "/courses/$course")->assertJsonPath('data.has_changes', true);

    ($this->as)('ana@ejemplo.test');
    $view = $this->school->call('GET', "/learn/courses/$course")->assertOk()->json('data');
    expect(collect($view['sections'][0]['items'])->pluck('title')->all())->toBe(['Bienvenida', 'Lectura', 'Video', 'Libro'])
        ->and($view['sections'][0]['items'][0]['text'])->toBe('Hola a todos')
        ->and($view['progress'])->toBe(0);
});

it('lo oculto no llega al alumno, ni su título', function (): void {
    [$course, , $items] = courseWithItems($this->school, ['Video' => ['visible' => false]]);
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana]]);
    $this->school->call('POST', "/courses/$course/publish");

    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', "/learn/courses/$course")->assertDontSee('Video')->assertDontSee('youtube');
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Video']}")->assertNotFound();
});

it('las condiciones se cumplen al entregar el contenido, no solo al listarlo', function (): void {
    [$course, , $items] = courseWithItems($this->school, [
        'Lectura' => ['opens_at' => now()->addDay()->toIso8601String()],
    ]);
    $this->school->call('PUT', "/items/{$items['Libro']}", ['section_id' => $this->school->call('GET', "/courses/$course")->json('data.sections.0.id'), 'title' => 'Libro', 'pages' => [['title' => 'Uno', 'body' => '']], 'rule' => ['after' => $items['Video']]])->assertOk();
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana]]);
    $this->school->call('POST', "/courses/$course/publish");

    ($this->as)('ana@ejemplo.test');
    $view = collect($this->school->call('GET', "/learn/courses/$course")->json('data.sections.0.items'))->keyBy('title');
    expect($view['Lectura']['lock']['reason'])->toBe('OPENS')->and($view['Libro']['lock'])->toBe(['reason' => 'AFTER', 'item' => 'Video']);
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Lectura']}")->assertStatus(423)->assertDontSee('Fracciones');
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Libro']}")->assertStatus(423);

    // Abrir el video lo completa y abre el libro
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Video']}")->assertOk()->assertJsonPath('data.content.url', 'https://www.youtube.com/watch?v=abc');
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Libro']}")->assertOk()->assertJsonPath('data.content.pages.0.title', 'Uno');
    $this->travel(2)->days();
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Lectura']}")->assertOk();
    expect($this->school->call('GET', "/learn/courses/$course")->json('data.progress'))->toBe(100);
});

it('en un curso en orden, cada elemento espera al anterior', function (): void {
    [$course, , $items] = courseWithItems($this->school, ['Lectura' => ['completion' => 'MANUAL']], sequential: true);
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana]]);
    $this->school->call('POST', "/courses/$course/publish");

    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Video']}")->assertStatus(423);
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Lectura']}")->assertOk()->assertJsonPath('data.done', false);
    // Se completa cuando lo marca, no al abrirlo
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Video']}")->assertStatus(423);
    $this->school->call('POST', "/learn/courses/$course/items/{$items['Lectura']}/done")->assertOk()->assertJsonPath('data.progress', 33);
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Video']}")->assertOk();
});

it('una condición en círculo se rechaza', function (): void {
    [$course, $section, $items] = courseWithItems($this->school, ['Lectura' => ['after' => null]]);
    $this->school->call('PUT', "/items/{$items['Lectura']}", ['section_id' => $section, 'title' => 'Lectura', 'text' => 'x', 'rule' => ['after' => $items['Video']]])->assertOk();

    $this->school->call('PUT', "/items/{$items['Video']}", ['section_id' => $section, 'title' => 'Video', 'url' => 'https://a.test', 'rule' => ['after' => $items['Lectura']]])
        ->assertJsonValidationErrorFor('rule.after');
    $this->school->call('PUT', "/items/{$items['Video']}", ['section_id' => $section, 'title' => 'Video', 'url' => 'https://a.test', 'rule' => ['after' => $items['Video']]])
        ->assertJsonValidationErrorFor('rule.after');
});

it('rechaza elementos que no sirven', function (array $item, string $field): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'title' => 'X', ...$item])->assertJsonValidationErrorFor($field);
})->with([
    'enlace sin https' => [['type' => 'LINK', 'url' => 'http://ejemplo.test'], 'url'],
    'enlace con código' => [['type' => 'LINK', 'url' => 'javascript:alert(1)'], 'url'],
    'página vacía' => [['type' => 'TEXT', 'text' => ''], 'text'],
    'libro sin páginas' => [['type' => 'BOOK', 'pages' => []], 'pages'],
    'carpeta vacía' => [['type' => 'FOLDER', 'file_ids' => []], 'file_ids'],
    'tipo inventado' => [['type' => 'INVENTADO'], 'type'],
    'sección de otro curso' => [['type' => 'LINK', 'url' => 'https://a.test', 'section_id' => '00000000-0000-4000-8000-000000000000'], 'section_id'],
    'cierre antes de apertura' => [['type' => 'LINK', 'url' => 'https://a.test', 'rule' => ['opens_at' => '2027-02-01', 'closes_at' => '2027-01-01']], 'rule.closes_at'],
]);

it('un archivo se entrega solo limpio, con un enlace que vence y que no sirve a otra persona', function (): void {
    $file = uploadFile($this->school, '%PDF-1.4 hola');
    $this->school->call('GET', "/files/$file")->assertJsonPath('data.status', 'CLEAN');
    [$course, $section] = courseWithItems($this->school);
    $item = collect($this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'DOCUMENT', 'title' => 'Guía', 'file_id' => $file])->json('data.sections.0.items'))->firstWhere('title', 'Guía')['id'];
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana, $this->beto]]);
    $this->school->call('POST', "/courses/$course/publish")->assertOk();

    ($this->as)('ana@ejemplo.test');
    $url = $this->school->call('GET', "/learn/courses/$course/items/$item")->json('data.content.file.url');
    $download = fn () => $this->get("http://{$this->school->slug}.nexoskill.test$url");
    expect($download()->assertOk()->streamedContent())->toBe('%PDF-1.4 hola');
    $download()->assertHeader('Content-Security-Policy', "default-src 'none'; sandbox")->assertHeader('X-Content-Type-Options', 'nosniff');

    $this->get("http://{$this->school->slug}.nexoskill.test".str_replace('signature=', 'signature=0', $url))->assertForbidden();
    ($this->as)('beto@ejemplo.test');
    $download()->assertForbidden();
    ($this->as)('ana@ejemplo.test');
    $this->travel(11)->minutes();
    $download()->assertForbidden();
});

it('un archivo con virus no se publica ni se entrega', function (): void {
    $file = uploadFile($this->school, VIRUS, 'notas.txt');
    $this->school->call('GET', "/files/$file")->assertJsonPath('data.status', 'INFECTED');
    [$course, $section] = courseWithItems($this->school);

    $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'DOCUMENT', 'title' => 'Guía', 'file_id' => $file])->assertJsonValidationErrorFor('file_id');
    expect(Storage::disk('files')->allFiles())->toBe([]);
});

it('solo acepta tipos de archivo conocidos, por su contenido y no por su nombre', function (string $content, string $name, string $kind): void {
    $this->school->call('POST', '/files', ['kind' => $kind, 'file' => UploadedFile::fake()->createWithContent($name, $content)])->assertJsonValidationErrorFor('file');
})->with([
    'programa disfrazado' => ["MZ\x90\x00\x03\x00\x00\x00", 'guia.pdf', 'document'],
    'página web' => ['<html><script>alert(1)</script></html>', 'guia.pdf', 'document'],
    'svg' => ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'dibujo.svg', 'document'],
    'pdf como audio' => ['%PDF-1.4 hola', 'audio.mp3', 'audio'],
]);

it('un alumno no sube archivos ni arma cursos', function (): void {
    ($this->as)('ana@ejemplo.test');
    $this->school->call('POST', '/files', ['kind' => 'document', 'file' => UploadedFile::fake()->createWithContent('a.pdf', '%PDF-1.4')])->assertForbidden();
    $this->school->call('POST', '/courses', ['title' => 'Mío'])->assertForbidden();
});

it('matricular dos veces no duplica; salir guarda el avance para cuando vuelva', function (): void {
    [$course, , $items] = courseWithItems($this->school);
    $this->school->call('POST', "/courses/$course/publish");
    $enroll = fn () => $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana]]);
    $enroll()->assertJsonPath('data.added', 1);
    $enroll()->assertJsonPath('data.added', 0);

    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Video']}")->assertOk();
    ($this->as)('docente@ejemplo.test');
    $this->school->call('DELETE', "/courses/$course/participants/{$this->ana}")->assertNoContent();
    $this->school->call('GET', "/courses/$course/participants")->assertJsonPath('data.students.0.status', 'CANCELLED');
    $enroll()->assertJsonPath('data.added', 1);
    $this->school->call('GET', "/courses/$course/participants")->assertJsonPath('data.students.0.status', 'ACTIVE')->assertJsonPath('data.students.0.progress', 33);
});

it('matricula por lista y dice quién no se encontró', function (): void {
    [$course] = courseWithItems($this->school);
    $list = "ana@ejemplo.test\n BETO@ejemplo.test ;extra\nnadie@ejemplo.test\ndocente@ejemplo.test\n\n";

    $this->school->call('POST', "/courses/$course/participants", ['list' => $list])
        ->assertJsonPath('data.added', 2)->assertJsonPath('data.unknown', ['nadie@ejemplo.test', 'docente@ejemplo.test']);
});

it('una sección matricula a sus alumnos de hoy y a los que entren después', function (): void {
    [$course] = courseWithItems($this->school);
    $this->school->call('DELETE', '/session');
    $this->school->asAdmin();
    $group = $this->school->call('POST', '/groups', ['name' => '4.º A 2027'])->assertCreated()->json('data.id');
    $this->school->call('POST', '/groups', ['name' => '4.º A 2027'])->assertJsonValidationErrorFor('name');
    $this->school->call('POST', "/groups/$group/members", ['student_ids' => [$this->ana]])->assertJsonPath('data.added', 1);

    $this->school->call('POST', "/courses/$course/groups", ['group_id' => $group])->assertJsonPath('data.added', 1);
    $this->school->call('POST', "/groups/$group/members", ['list' => 'beto@ejemplo.test'])->assertJsonPath('data.added', 1);
    expect(collect($this->school->call('GET', "/courses/$course/participants")->json('data.students'))->pluck('email')->sort()->values()->all())
        ->toBe(['ana@ejemplo.test', 'beto@ejemplo.test']);
    $this->school->call('GET', '/groups')->assertJsonPath('data.0.members', 2)->assertJsonPath('data.0.courses.0.title', 'Matemática');
});

it('solo el administrador gestiona secciones y elige docentes', function (): void {
    $this->school->call('POST', '/groups', ['name' => 'X'])->assertForbidden();
    [$course] = courseWithItems($this->school);

    $this->school->call('DELETE', '/session');
    $this->school->asAdmin();
    $other = $this->school->person('TEACHER', 'otro@ejemplo.test');
    $this->school->call('PUT', "/courses/$course/teachers", ['teacher_ids' => [$other, $this->ana]])->assertUnprocessable()->assertJsonPath('code', 'NEEDS_ROLE');
    $this->school->call('PUT', "/courses/$course/teachers", ['teacher_ids' => [$other]])->assertNoContent();
    expect(collect($this->school->call('GET', "/courses/$course")->json('data.teachers'))->pluck('email')->all())->toBe(['otro@ejemplo.test']);
});

it('el logo se rehace como WebP, y lo que no es imagen se rechaza', function (): void {
    $this->school->call('DELETE', '/session');
    $this->school->asAdmin();
    $png = UploadedFile::fake()->image('logo.png', 1200, 600);
    $url = $this->school->call('POST', '/institution/logo', ['logo' => $png])->assertOk()->json('data.logo');

    $this->school->call('GET', '/institution')->assertJsonPath('data.logo', $url);
    $logo = $this->get("http://{$this->school->slug}.nexoskill.test$url")->assertOk()->assertHeader('Content-Type', 'image/webp');
    expect(getimagesizefromstring($logo->streamedContent()))->toMatchArray([0 => 512, 1 => 256]);

    $svg = UploadedFile::fake()->createWithContent('logo.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
    $this->school->call('POST', '/institution/logo', ['logo' => $svg])->assertJsonValidationErrorFor('logo');
});

it('la entrega de un alumno no sirve como material de un curso', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $work = $this->school->file($this->school->person(), 'task_work');
    $add = fn (string $file) => $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'DOCUMENT', 'title' => 'Guía', 'file_id' => $file]);
    $add($work)->assertJsonValidationErrorFor('file_id');
    $add($this->school->file($this->school->person(), 'course_resource'))->assertCreated();
});

it('un elemento cerrado sigue pidiendo lo anterior', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $add = fn (array $item) => $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], ...$item])->assertCreated()->json('data.sections.0.items');
    $first = $add(['type' => 'TEXT', 'title' => 'Lectura', 'text' => 'Hola'])[0]['id'];
    $wall = $add(['type' => 'WALL', 'title' => 'Muro', 'shared' => ['text' => '', 'review' => false], 'rule' => ['after' => $first, 'closes_at' => now()->addHour()->toIso8601String()]])[1]['id'];
    $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana]]);
    $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
    $this->travel(61)->minutes();
    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', "/courses/{$course['id']}/wall/$wall")->assertStatus(423);
    $this->school->call('POST', "/learn/courses/{$course['id']}/items/$first/done")->assertSuccessful();
    $this->school->call('GET', "/courses/{$course['id']}/wall/$wall")->assertOk();
});

it('un curso puede tener otro nivel que su institución, y el alumno lo ve al publicar', function (): void {
    School::changesWait();
    [$course,, $items] = courseWithItems($this->school);
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->ana]]);
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    $this->school->call('PUT', "/courses/$course", ['title' => 'Matemática', 'level' => 'OTRO'])->assertJsonValidationErrorFor('level');
    $this->school->call('PUT', "/courses/$course", ['title' => 'Matemática', 'level' => 'HIGHER'])->assertOk()->assertJsonPath('data.level', 'HIGHER')->assertJsonPath('data.has_changes', true);

    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', "/learn/courses/$course")->assertJsonPath('data.level', null);
    ($this->as)('docente@ejemplo.test');
    $this->school->call('POST', "/courses/$course/publish")->assertOk();

    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data.0.level', 'HIGHER');
    $this->school->call('GET', "/learn/courses/$course")->assertJsonPath('data.level', 'HIGHER');
    $this->school->call('GET', "/learn/courses/$course/items/{$items['Lectura']}")->assertJsonPath('data.level', 'HIGHER');
});
