<?php

declare(strict_types=1);

use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Física'])->assertCreated()->json('data');
    $this->course = $course['id'];
    $this->section = $course['sections'][0]['id'];
    $this->link = fn (string $title) => $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, 'type' => 'LINK', 'title' => $title, 'url' => 'https://ejemplo.test/']);
    $this->seen = function (): array {
        ($this->as)('ana');
        $titles = array_column($this->school->call('GET', "/learn/courses/{$this->course}")->json('data.sections.0.items') ?? [], 'title');
        ($this->as)('docente');

        return $titles;
    };
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana]])->assertOk();
});

it('un curso oculto espera; visible, cada cambio se ve enseguida', function (): void {
    ($this->link)('Uno')->assertJsonPath('data.version', null)->assertJsonPath('data.has_changes', true);
    expect($this->school->call('GET', "/courses/{$this->course}")->json('data.sections.0.title'))->toBe('Módulo 1');
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk()->assertJsonPath('data.version', 1);
    ($this->link)('Dos')->assertJsonPath('data.version', 2)->assertJsonPath('data.has_changes', false);
    expect(($this->seen)())->toBe(['Uno', 'Dos']);
    // Las versiones anteriores quedan
    expect(School::db()->table('course_versions')->where('course_id', $this->course)->count())->toBe(2)
        ->and(School::db()->table('audit_events')->where('subject_id', $this->course)->where('action', 'course.published')->count())->toBe(1);
});

it('lo que está a medio escribir no aparece, no detiene lo demás y dice qué le falta', function (): void {
    ($this->link)('Uno');
    $this->school->call('PUT', "/courses/{$this->course}/visible", ['visible' => true])->assertOk()->assertJsonPath('data.version', 1);
    $quiz = $this->school->call('POST', '/calendar/items', ['course_id' => $this->course, 'section_id' => $this->section, 'type' => 'QUIZ', 'title' => 'Parcial', 'minutes' => 60, 'opens_at' => now()->addDay()->toIso8601String(), 'closes_at' => now()->addDays(2)->toIso8601String()])->assertCreated()->json('data.id');
    ($this->link)('Dos')->assertJsonPath('data.has_changes', false)->assertJsonPath('data.publish_problem', '«Parcial» todavía no tiene preguntas: agrégalas u ocúltalo.');
    expect(($this->seen)())->toBe(['Uno', 'Dos']);
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}/items/$quiz")->assertNotFound();
    ($this->as)('docente');
    $this->school->call('DELETE', "/items/$quiz")->assertOk()->assertJsonPath('data.publish_problem', null);
});

it('lo que ya veían y quedó a medias se sigue viendo como estaba', function (): void {
    $settings = ['text' => '¿Cuál?', 'options' => [['label' => 'Agua'], ['label' => 'Aire']], 'results' => 'AFTER', 'change' => true];
    $choice = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, 'type' => 'CHOICE', 'title' => 'Votar', 'shared' => $settings])->assertCreated()->json('data.sections.0.items.0');
    $this->school->call('PUT', "/courses/{$this->course}/visible", ['visible' => true])->assertOk();
    ($this->as)('ana');
    $this->school->call('PUT', "/courses/{$this->course}/choice/{$choice['id']}", ['option_id' => $choice['shared']['options'][0]['id']])->assertOk();
    ($this->as)('docente');
    $this->school->call('PUT', "/items/{$choice['id']}", ['section_id' => $this->section, 'title' => 'Votar ya', 'shared' => [...$settings, 'options' => [['label' => 'Tierra'], ['label' => 'Fuego']]]])->assertOk()
        ->assertJsonPath('data.publish_problem', fn (string $why): bool => str_contains($why, 'ya tiene votos'));
    ($this->link)('Dos')->assertCreated();
    expect(($this->seen)())->toBe(['Votar', 'Dos']);
});

it('ocultar el curso lo quita a los alumnos y conserva todo; al mostrarlo vuelve igual', function (): void {
    ($this->link)('Uno');
    $page = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, 'type' => 'TEXT', 'title' => 'Leer', 'text' => 'Hola'])->json('data.sections.0.items.1.id');
    $show = fn (bool $on) => $this->school->call('PUT', "/courses/{$this->course}/visible", ['visible' => $on])->assertOk();
    $show(true);
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}/items/$page")->assertOk();
    $progress = $this->school->call('GET', "/learn/courses/{$this->course}")->json('data.progress');
    expect($progress)->toBeGreaterThan(0);

    ($this->as)('docente');
    $show(false)->assertJsonPath('data.version', null);
    // Mientras está oculto se sigue armando, y nadie lo ve
    ($this->link)('Dos')->assertJsonPath('data.version', null);
    $this->school->call('GET', '/courses')->assertJsonPath('data.0.state', 'DRAFT');
    $this->school->call('GET', "/courses/{$this->course}/participants")->assertJsonPath('data.students.0.progress', $progress);
    $this->school->call('GET', "/courses/{$this->course}/report")->assertOk()->assertJsonPath('data.published', true)->assertJsonPath('data.enrolled', 1);
    ($this->as)('ana');
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data', []);
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertNotFound();
    $this->school->call('GET', "/learn/courses/{$this->course}/items/$page")->assertNotFound();

    ($this->as)('docente');
    // Archivar y sacar del archivo no lo muestra
    foreach ([true, false] as $archived) {
        $this->school->call('PUT', "/courses/{$this->course}/archived", ['archived' => $archived])->assertNoContent();
    }
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertNotFound();
    ($this->as)('docente');
    $show(true)->assertJsonPath('data.version', 2);
    expect(($this->seen)())->toBe(['Uno', 'Leer', 'Dos'])
        ->and(School::db()->table('enrollment_progress')->where('course_id', $this->course)->count())->toBeGreaterThan(0)
        ->and(School::db()->table('audit_events')->where('subject_id', $this->course)->where('action', 'course.hidden')->count())->toBe(1);
});

it('se crea visible u oculto; una copia nace oculta si no se pide otra cosa', function (): void {
    $this->school->call('POST', '/courses', ['title' => 'Química', 'visible' => true])->assertCreated()->assertJsonPath('data.version', 1);
    $this->school->call('POST', '/courses', ['title' => 'Biología', 'visible' => false])->assertCreated()->assertJsonPath('data.version', null);
    $this->school->call('PUT', "/courses/{$this->course}/visible", ['visible' => true]);
    $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Copia'])->assertCreated()->assertJsonPath('data.version', null);
    $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Otra', 'visible' => true])->assertCreated()->assertJsonPath('data.version', 1);
});

it('el nombre corto se pone al crear, no se repite y encuentra el curso', function (): void {
    $id = $this->school->call('POST', '/courses', ['title' => 'Matemática', 'short_name' => 'BMA 03'])->assertCreated()->assertJsonPath('data.short_name', 'BMA 03')->json('data.id');
    $this->school->call('POST', '/courses', ['title' => 'Matemática', 'short_name' => 'bma 03'])->assertJsonValidationErrorFor('short_name');
    $this->school->call('GET', '/courses?q=bma')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $id);
    $this->school->call('POST', "/courses/$id/copy", ['title' => 'Copia'])->assertCreated()->assertJsonPath('data.short_name', null);
    $this->school->call('POST', "/courses/$id/copy", ['title' => 'Copia 2', 'short_name' => 'BMA 03'])->assertJsonValidationErrorFor('short_name');
    expect(School::db()->table('courses')->where('title', 'Copia 2')->where('tenant_id', $this->school->tenant)->exists())->toBeFalse();
});

it('quien edita pero no puede mostrar deja su cambio esperando, y crea cursos ocultos', function (): void {
    ($this->link)('Uno');
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    ($this->as)('admin');
    $role = $this->school->call('POST', '/roles', ['name' => 'Docente que no publica', 'base_role' => 'TEACHER', 'permissions' => ['courses.edit', 'courses.create']])->assertCreated()->json('created');
    $teacher = $this->school->call('GET', '/people?role=TEACHER')->json('data.0.id');
    $this->school->call('PUT', "/people/$teacher/role", ['role_id' => $role])->assertOk();
    ($this->as)('docente');
    ($this->link)('Dos')->assertCreated()->assertJsonPath('data.has_changes', true)->assertJsonPath('data.version', 1);
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertForbidden();
    $this->school->call('PUT', "/courses/{$this->course}/visible", ['visible' => false])->assertForbidden();
    // Puede crear, pero nace oculto aunque lo pida
    $this->school->call('POST', '/courses', ['title' => 'Otro', 'visible' => true])->assertCreated()->assertJsonPath('data.version', null);
    $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Copia', 'visible' => true])->assertCreated()->assertJsonPath('data.version', null);
    expect(($this->seen)())->toBe(['Uno']);
});
