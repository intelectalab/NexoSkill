<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-03-10 17:00:00');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Costura'])->assertCreated()->json('data');
    $this->course = $course['id'];
    $this->section = $course['sections'][0]['id'];
    $this->rule = fn (?array $conditions, array $more = []): array => ['visible' => true, 'required' => true, 'completion' => 'VIEW', 'opens_at' => null, 'closes_at' => null, 'after' => null, ...$more, 'conditions' => $conditions];
    /** Agrega algo al final y devuelve su id. */
    $this->add = function (string $title, array $more = [], ?string $section = null): string {
        $sections = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $section ?? $this->section, 'type' => 'TEXT', 'title' => $title, 'text' => 'x', ...$more])->assertCreated()->json('data.sections');

        return collect($sections)->flatMap(fn (array $s): array => $s['items'])->firstWhere('title', $title)['id'];
    };
    $this->task = ['type' => 'TASK', 'graded' => ['text' => 'Hazlo', 'due_at' => null, 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => []]];
    $this->open = function (): void {
        $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
        $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana, $this->beto]])->assertOk();
    };
    /** El candado que ve un alumno en algo; null: abierto. */
    $this->lock = function (string $who, string $item): ?array {
        ($this->as)($who);

        return collect($this->school->call('GET', "/learn/courses/{$this->course}")->assertOk()->json('data.sections'))->flatMap(fn (array $s): array => $s['items'])->firstWhere('id', $item)['lock'];
    };
});

it('una nota en la primera y haber terminado la segunda: con una sola no alcanza, con las dos se abre', function (): void {
    $one = ($this->add)('Molde', $this->task);
    $two = ($this->add)('Telas');
    $three = ($this->add)('Vestido', ['rule' => ($this->rule)(['join' => 'ALL', 'list' => [['kind' => 'GRADE', 'item' => $one, 'min' => 70], ['kind' => 'DONE', 'item' => $two]]])]);
    ($this->open)();
    $grade = function (string $who, string $grade) use ($one): void {
        ($this->as)($who);
        $this->school->call('PUT', "/learn/courses/{$this->course}/tasks/$one", ['text' => 'Listo', 'file_ids' => [], 'submit' => true])->assertOk();
        $work = School::db()->table('task_submissions')->where('student_id', $this->$who)->value('id');
        ($this->as)('docente');
        $this->school->call('POST', "/task-works/$work/grade", ['grade' => $grade, 'feedback' => null])->assertOk();
    };
    // Al comienzo lee las dos cosas que le faltan
    $lock = ($this->lock)('ana', $three);
    expect($lock['reason'])->toBe('CONDITIONS')->and($lock['any'])->toBeFalse()
        ->and(array_column($lock['missing'], 'item'))->toBe(['Molde', 'Telas'])->and($lock['missing'][0]['min'])->toBe(70);
    foreach (['ana', 'beto'] as $who) {
        ($this->as)($who);
        $this->school->call('GET', "/learn/courses/{$this->course}/items/$two")->assertOk();
    }
    $grade('ana', '12');
    $grade('beto', '14');
    // Ana terminó la segunda y no llegó a la nota: ni la ve abierta ni la abre por su dirección
    expect(array_column(($this->lock)('ana', $three)['missing'], 'item'))->toBe(['Molde'])->and(($this->lock)('beto', $three))->toBeNull();
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}/items/$three")->assertStatus(423);
    ($this->as)('beto');
    $this->school->call('GET', "/learn/courses/{$this->course}/items/$three")->assertOk();
});

it('con «cualquiera» basta una, y una fecha se cumple sola', function (): void {
    $one = ($this->add)('Telas');
    $two = ($this->add)('Hilos', ['rule' => ($this->rule)(['join' => 'ANY', 'list' => [['kind' => 'DONE', 'item' => $one], ['kind' => 'FROM', 'at' => '2027-03-12T10:00:00Z']]])]);
    ($this->open)();
    expect(($this->lock)('ana', $two))->toMatchArray(['reason' => 'CONDITIONS', 'any' => true])->and(($this->lock)('beto', $two))->not->toBeNull();
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}/items/$one")->assertOk();
    expect(($this->lock)('ana', $two))->toBeNull()->and(($this->lock)('beto', $two))->not->toBeNull();
    $this->travelTo('2027-03-12 10:01:00');
    expect(($this->lock)('beto', $two))->toBeNull();
});

it('un módulo entero se abre con sus condiciones, y solo para quien es de esa sección', function (): void {
    $group = School::db()->table('groups')->insertGetId(['tenant_id' => $this->school->tenant, 'name' => 'Tarde']);
    School::db()->table('group_members')->insert(['tenant_id' => $this->school->tenant, 'group_id' => $group, 'user_id' => $this->ana]);
    $sections = $this->school->call('POST', "/courses/{$this->course}/sections", ['title' => 'Taller'])->assertSuccessful()->json('data.sections');
    $second = end($sections)['id'];
    ($this->add)('Telas');
    $inside = ($this->add)('Máquina', [], $second);
    $set = fn (?array $conditions) => $this->school->call('PUT', "/sections/$second/conditions", ['conditions' => $conditions]);
    $wanted = ['join' => 'ALL', 'list' => [['kind' => 'GROUP', 'group' => $group]]];
    $set($wanted)->assertUnprocessable()->assertJsonValidationErrors('conditions.list.0.group');
    $this->school->call('POST', "/courses/{$this->course}/groups", ['group_id' => $group])->assertSuccessful();
    $set($wanted)->assertOk()->assertJsonPath('data.sections.1.conditions.list.0.group', $group);
    ($this->open)();
    expect(($this->lock)('ana', $inside))->toBeNull()->and(($this->lock)('beto', $inside)['missing'][0])->toMatchArray(['kind' => 'GROUP', 'group' => 'Tarde']);
    ($this->as)('docente');
    $set(null)->assertOk()->assertJsonPath('data.sections.1.conditions', null);
});

it('no se guarda lo que nunca se abriría ni lo que no se entiende', function (): void {
    $one = ($this->add)('Telas');
    $two = ($this->add)('Hilos', ['rule' => ($this->rule)(['join' => 'ALL', 'list' => [['kind' => 'DONE', 'item' => $one]]])]);
    $save = fn (array $list) => $this->school->call('PUT', "/items/$one", ['section_id' => $this->section, 'type' => 'TEXT', 'title' => 'Telas', 'text' => 'x', 'rule' => ($this->rule)(['join' => 'ALL', 'list' => $list])]);
    $save([['kind' => 'DONE', 'item' => $two]])->assertUnprocessable()->assertJsonValidationErrors('rule.conditions');
    $save([['kind' => 'DONE', 'item' => $one]])->assertUnprocessable()->assertJsonValidationErrors('rule.conditions.list.0.item');
    $save([['kind' => 'GRADE', 'item' => $two]])->assertUnprocessable()->assertJsonValidationErrors('rule.conditions.list.0.min');
    $save([['kind' => 'GRADE', 'item' => $two, 'min' => 90, 'max' => 50]])->assertUnprocessable();
    $save([['kind' => 'FROM']])->assertUnprocessable()->assertJsonValidationErrors('rule.conditions.list.0.at');
    // La sección que lo lleva tampoco puede esperar a algo suyo
    $this->school->call('PUT', "/sections/{$this->section}/conditions", ['conditions' => ['join' => 'ALL', 'list' => [['kind' => 'DONE', 'item' => $one]]]])->assertUnprocessable()->assertJsonValidationErrors('conditions');
    expect($this->school->call('GET', "/courses/{$this->course}")->json('data.sections.0.conditions'))->toBeNull();
});

it('al copiar el curso, cada condición apunta a lo de la copia', function (): void {
    $one = ($this->add)('Telas');
    ($this->add)('Hilos', ['rule' => ($this->rule)(['join' => 'ALL', 'list' => [['kind' => 'DONE', 'item' => $one]]])]);
    $copy = $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Costura 2'])->assertSuccessful()->json('data.id');
    $items = $this->school->call('GET', "/courses/$copy")->assertOk()->json('data.sections.0.items');
    expect($items[1]['rule']['conditions']['list'][0]['item'])->toBe($items[0]['id'])->not->toBe($one);
});

it('un curso en orden, sin condiciones, sigue igual', function (): void {
    ($this->add)('Telas');
    $two = ($this->add)('Hilos');
    $this->school->call('PUT', "/courses/{$this->course}", ['title' => 'Costura', 'sequential' => true])->assertOk();
    ($this->open)();
    expect(($this->lock)('ana', $two))->toBe(['reason' => 'AFTER', 'item' => 'Telas']);
});

it('la rejilla cruza a cada alumno con cada actividad, y no cuenta a quien no le toca', function (): void {
    $group = School::db()->table('groups')->insertGetId(['tenant_id' => $this->school->tenant, 'name' => 'Tarde']);
    School::db()->table('group_members')->insert(['tenant_id' => $this->school->tenant, 'group_id' => $group, 'user_id' => $this->ana]);
    $this->school->call('POST', "/courses/{$this->course}/groups", ['group_id' => $group])->assertSuccessful();
    $one = ($this->add)('Telas');
    $two = ($this->add)('Hilos');
    $some = ($this->add)('Solo tarde', ['rule' => ($this->rule)(null, ['required' => false, 'groups' => [$group]])]);
    ($this->open)();
    ($this->as)('ana');
    foreach ([$one, $two] as $item) {
        $this->school->call('GET', "/learn/courses/{$this->course}/items/$item")->assertOk();
    }
    ($this->as)('docente');
    $grid = $this->school->call('GET', "/courses/{$this->course}/report/grid")->assertOk()->json('data');
    $of = fn (string $id): array => collect($grid['people'])->firstWhere('id', $id);
    expect(array_column($grid['items'], 'id'))->toBe([$one, $two, $some])
        ->and($of($this->ana))->toMatchArray(['done' => [$one, $two], 'skips' => [], 'finished' => 2, 'required' => 2])
        ->and($of($this->beto))->toMatchArray(['done' => [], 'skips' => [$some], 'finished' => 0, 'required' => 2]);
    ($this->as)('ana');
    $this->school->call('GET', "/courses/{$this->course}/report/grid")->assertForbidden();
});
