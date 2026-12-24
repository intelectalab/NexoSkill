<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'luis' => 'STUDENT', 'eva' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->items = [];
    $this->course = function (string $title, bool $publish = true): string {
        $id = $this->school->call('POST', '/courses', ['title' => $title])->assertCreated()->json('data.id');
        $section = $this->school->call('POST', "/courses/$id/sections", ['title' => 'Unidad 1'])->json('data.sections.0.id');
        $this->school->call('POST', "/courses/$id/items", ['section_id' => $section, 'type' => 'LINK', 'title' => 'Uno', 'url' => 'https://ejemplo.test/'])->assertCreated();
        $publish && $this->school->call('POST', "/courses/$id/publish")->assertOk();
        $this->items[$id] = School::db()->table('course_resources')->where('course_id', $id)->value('id');

        return $id;
    };
    $this->save = fn (array $courses, array $change = [], ?string $id = null) => $this->school->call($id === null ? 'POST' : 'PUT', '/paths'.($id === null ? '' : "/$id"), ['name' => 'Ciencias', 'audience' => 'Para quien empieza', 'visible' => true, 'courses' => $courses, ...$change]);
    $this->mine = fn (): array => $this->school->call('GET', '/learn/paths')->assertOk()->json('data');
    $this->finish = fn (string $course) => $this->school->call('POST', "/learn/courses/$course/items/{$this->items[$course]}/done")->assertSuccessful();

    ($this->as)('admin');
    $this->a = ($this->course)('Álgebra');
    $this->b = ($this->course)('Biología');
    $this->draft = ($this->course)('En preparación', false);
});

it('el alumno sigue una ruta en su orden, sin inscribirse en nada', function (): void {
    $id = ($this->save)([$this->b, $this->draft, $this->a])->assertOk()->assertJsonPath('data.0.courses.1.published', false)->json('data.0.id');

    ($this->as)('luis');
    $paths = ($this->mine)();
    // Lo que no está publicado no se nombra
    expect(array_column($paths[0]['courses'], 'title'))->toBe(['Biología', 'Álgebra'])
        ->and(array_column($paths[0]['courses'], 'state'))->toBe(['OUT', 'OUT'])
        ->and($paths[0]['following'])->toBeFalse();
    $this->school->call('PUT', "/learn/paths/$id/following")->assertOk()->assertJsonPath('data.0.following', true);
    expect(School::db()->table('enrollments')->where('student_id', $this->luis)->count())->toBe(0);

    // Lo que elige uno no lo ve otro
    ($this->as)('eva');
    expect(($this->mine)()[0]['following'])->toBeFalse();
    ($this->as)('admin');
    $this->school->call('GET', '/paths')->assertOk()->assertJsonPath('data.0.followers', 1);

    ($this->as)('luis');
    $this->school->call('DELETE', '/learn/paths/following')->assertOk()->assertJsonPath('data.0.following', false);
});

it('un curso terminado sigue terminado aunque el alumno ya no esté en él', function (): void {
    ($this->save)([$this->a, $this->b])->assertOk();
    foreach ([$this->a, $this->b] as $course) {
        $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->luis]])->assertSuccessful();
    }
    ($this->as)('luis');
    ($this->finish)($this->a);
    expect(array_column(($this->mine)()[0]['courses'], 'state'))->toBe(['DONE', 'IN']);

    ($this->as)('admin');
    foreach ([$this->a, $this->b] as $course) {
        $this->school->call('DELETE', "/courses/$course/participants/{$this->luis}")->assertSuccessful();
    }
    ($this->as)('luis');
    expect(array_column(($this->mine)()[0]['courses'], 'state'))->toBe(['DONE', 'OUT']);
});

it('seguir otra ruta reemplaza a la anterior, y eliminarla no toca los cursos', function (): void {
    $one = ($this->save)([$this->a])->json('data.0.id');
    $two = ($this->save)([$this->b], ['name' => 'Letras'])->json('data.1.id');
    ($this->as)('luis');
    $this->school->call('PUT', "/learn/paths/$one/following")->assertOk();
    $this->school->call('PUT', "/learn/paths/$two/following")->assertOk()->assertJsonPath('data.0.following', false)->assertJsonPath('data.1.following', true);

    ($this->as)('admin');
    $this->school->call('DELETE', "/paths/$two")->assertOk()->assertJsonCount(1, 'data');
    $this->school->call('DELETE', "/paths/$two")->assertNotFound();
    expect(School::db()->table('courses')->where('id', $this->b)->exists())->toBeTrue()
        ->and(School::db()->table('learner_path_choices')->where('user_id', $this->luis)->exists())->toBeFalse();
});

it('lo que no se muestra no existe para el alumno', function (): void {
    $id = ($this->save)([$this->a], ['visible' => false])->assertOk()->json('data.0.id');
    ($this->as)('luis');
    expect(($this->mine)())->toBe([]);
    $this->school->call('PUT', "/learn/paths/$id/following")->assertNotFound();
    $this->school->call('PUT', '/learn/paths/'.Str::uuid().'/following')->assertNotFound();
});

it('no acepta una ruta vacía, repetida ni con cursos que no existen', function (): void {
    ($this->save)([])->assertJsonValidationErrorFor('courses');
    ($this->save)([$this->draft])->assertJsonValidationErrorFor('courses');
    ($this->save)([(string) Str::uuid()])->assertJsonValidationErrorFor('courses');
    ($this->save)([$this->a], ['name' => '  '])->assertJsonValidationErrorFor('name');
    // Sin publicar se puede guardar mientras no se muestre
    $id = ($this->save)([$this->draft], ['visible' => false])->assertOk()->json('data.0.id');
    ($this->save)([$this->a], ['name' => 'CIENCIAS'])->assertJsonValidationErrorFor('name');
    ($this->save)([$this->b, $this->a], [], $id)->assertOk()->assertJsonPath('data.0.courses.0.title', 'Biología')->assertJsonPath('data.0.visible', true);
    ($this->save)([$this->a], ['name' => 'Otra'], (string) Str::uuid())->assertNotFound();
});

it('solo el administrador arma rutas, y solo el alumno las sigue', function (): void {
    foreach (['docente', 'luis'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', '/paths')->assertForbidden();
        ($this->save)([$this->a])->assertForbidden();
    }
    ($this->as)('docente');
    $this->school->call('GET', '/learn/paths')->assertForbidden();
});
