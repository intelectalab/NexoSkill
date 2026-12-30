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

it('un curso nuevo espera su botón; ya publicado, cada cambio se ve enseguida', function (): void {
    ($this->link)('Uno')->assertJsonPath('data.version', null)->assertJsonPath('data.has_changes', true);
    expect($this->school->call('GET', "/courses/{$this->course}")->json('data.sections.0.title'))->toBe('Módulo 1');
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk()->assertJsonPath('data.version', 1);
    ($this->link)('Dos')->assertJsonPath('data.version', 2)->assertJsonPath('data.has_changes', false);
    expect(($this->seen)())->toBe(['Uno', 'Dos']);
    // Las versiones anteriores quedan
    expect(School::db()->table('course_versions')->where('course_id', $this->course)->count())->toBe(2)
        ->and(School::db()->table('audit_events')->where('subject_id', $this->course)->where('action', 'course.published')->count())->toBe(1);
});

it('lo que no se puede publicar no toca lo que ven los alumnos, y dice qué falta', function (): void {
    ($this->link)('Uno');
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $draft = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, 'type' => 'QUIZ', 'title' => 'Parcial', 'graded' => ['questions' => [], 'minutes' => 30, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END']]);
    if ($draft->status() === 201) {
        expect($draft->json('data.has_changes'))->toBeTrue()->and($draft->json('data.publish_problem'))->toContain('todavía no tiene preguntas');
    }
    expect(($this->seen)())->toBe(['Uno']);
});

it('quien edita pero no publica deja su cambio esperando, y tampoco crea cursos', function (): void {
    ($this->link)('Uno');
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    ($this->as)('admin');
    $role = $this->school->call('POST', '/roles', ['name' => 'Docente que no publica', 'base_role' => 'TEACHER', 'permissions' => ['courses.edit']])->assertCreated()->json('created');
    $teacher = $this->school->call('GET', '/people?role=TEACHER')->json('data.0.id');
    $this->school->call('PUT', "/people/$teacher/role", ['role_id' => $role])->assertOk();
    ($this->as)('docente');
    ($this->link)('Dos')->assertCreated()->assertJsonPath('data.has_changes', true)->assertJsonPath('data.version', 1);
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertForbidden();
    $this->school->call('POST', '/courses', ['title' => 'Otro'])->assertForbidden();
    $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Copia'])->assertForbidden();
    expect(($this->seen)())->toBe(['Uno']);
});
