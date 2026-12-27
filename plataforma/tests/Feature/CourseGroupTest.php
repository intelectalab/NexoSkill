<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-03-10 15:00:00');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'ajeno' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
        School::asSystem(fn ($db) => $db->table('users')->where('id', $this->$name)->update(['first_name' => ucfirst($name)]));
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $made = $this->school->call('POST', '/courses', ['title' => 'Álgebra'])->json('data');
    [$this->course, $this->section] = [$made['id'], $made['sections'][0]['id']];
    $this->add = fn (array $item) => $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, ...$item])->assertCreated();
    $this->live = fn (string $title, string $at, array $rule = []) => ($this->add)(['type' => 'LIVE', 'title' => $title, 'rule' => $rule,
        'shared' => ['text' => '', 'url' => 'https://meet.google.com/abc-defg-hij', 'starts_at' => $at, 'minutes' => 45, 'recording_url' => null, 'cancelled' => false]]);
    $this->enroll = fn (string ...$who) => $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => array_map(fn (string $w): string => $this->$w, $who)])->assertOk();
    $this->publish = fn () => $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->tabs = fn (): array => array_intersect_key($this->school->call('GET', "/learn/courses/{$this->course}")->assertOk()->json('data'), ['classes' => 1, 'timetable' => 1, 'people' => 1]);
});

it('el alumno ve sus clases y su horario dentro del curso, sin el enlace de la sala', function (): void {
    ($this->add)(['type' => 'TEXT', 'title' => 'Uno', 'text' => 'x']);
    ($this->enroll)('ana');
    ($this->publish)();
    ($this->as)('ana');
    expect(($this->tabs)())->toBe(['classes' => false, 'timetable' => false, 'people' => false]);

    ($this->as)('docente');
    ($this->live)('Repaso', '2027-03-12T15:00:00Z');
    ($this->live)('Escondida', '2027-03-13T15:00:00Z', ['visible' => false]);
    ($this->publish)();
    $this->school->call('POST', '/schedule', ['course_id' => $this->course, 'title' => null, 'campus_id' => null, 'room' => null, 'weekday' => 1, 'starts' => '08:00', 'ends' => '09:30'])->assertCreated();
    ($this->as)('ana');
    expect(($this->tabs)())->toBe(['classes' => true, 'timetable' => true, 'people' => false]);
    $shown = $this->school->call('GET', "/learn/courses/{$this->course}/classes")->assertOk()->assertJsonCount(1, 'data.live')->assertJsonPath('data.live.0.title', 'Repaso')
        ->assertJsonPath('data.live.0.recording', false)->assertJsonPath('data.live.0.locked', false)->assertJsonCount(1, 'data.week')->assertJsonPath('data.week.0.starts', '08:00');
    expect($shown->getContent())->not->toContain('meet.google');
    ($this->as)('ajeno');
    $this->school->call('GET', "/learn/courses/{$this->course}/classes")->assertNotFound();
});

it('los compañeros se ven por su nombre y nada más, y solo quien está en el curso', function (): void {
    ($this->add)(['type' => 'TEXT', 'title' => 'Uno', 'text' => 'x']);
    ($this->enroll)('beto', 'ana');
    ($this->publish)();
    ($this->as)('ana');
    expect(($this->tabs)()['people'])->toBeTrue();
    $shown = $this->school->call('GET', "/learn/courses/{$this->course}/people")->assertOk()->assertJsonCount(1, 'data.teachers')->assertJsonCount(2, 'data.students');
    expect($shown->json('data.students.0'))->toBe(['name' => 'Ana Prueba', 'me' => true])->and($shown->json('data.students.1'))->toBe(['name' => 'Beto Prueba', 'me' => false])
        ->and($shown->getContent())->not->toContain('@ejemplo.test')->not->toContain($this->beto);
    ($this->as)('ajeno');
    $this->school->call('GET', "/learn/courses/{$this->course}/people")->assertNotFound();

    // A su ritmo cada quien va por su cuenta
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/{$this->course}", ['mode' => 'SELF'])->assertOk();
    ($this->as)('ana');
    expect(($this->tabs)()['people'])->toBeFalse();
    $this->school->call('GET', "/learn/courses/{$this->course}/people")->assertNotFound();
});

it('un elemento puede ser solo de algunas secciones: los demás no lo ven en ninguna parte', function (): void {
    $admin = $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    expect($admin)->not->toBeEmpty();
    ($this->as)('admin');
    $group = $this->school->call('POST', '/groups', ['name' => '4.º A'])->assertCreated()->json('data.id');
    $other = $this->school->call('POST', '/groups', ['name' => '4.º B'])->json('data.id');
    $this->school->call('POST', "/groups/$group/members", ['student_ids' => [$this->ana]])->assertOk();
    ($this->enroll)('ana', 'beto');
    $this->school->call('POST', "/courses/{$this->course}/groups", ['group_id' => $group])->assertOk();

    ($this->as)('docente');
    $text = ['type' => 'TEXT', 'title' => 'Para todos', 'text' => 'x'];
    ($this->add)($text);
    $send = fn (array $item) => $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, ...$item]);
    // De una sección que no está en el curso, ninguna, o algo que lleva nota
    $send([...$text, 'rule' => ['groups' => [$other]]])->assertJsonValidationErrorFor('rule.groups.0');
    $send([...$text, 'rule' => ['groups' => []]])->assertJsonValidationErrorFor('rule.groups');
    $send(['type' => 'TASK', 'title' => 'Tarea', 'rule' => ['groups' => [$group]], 'graded' => ['text' => 'x', 'due_at' => null, 'late' => 'NO', 'allow_text' => true, 'allow_file' => false]])->assertJsonValidationErrorFor('rule.groups');
    $send([...$text, 'title' => 'Refuerzo de 4.º A', 'rule' => ['groups' => [$group], 'required' => true]])->assertCreated()
        ->assertJsonPath('data.groups.0.name', '4.º A')->assertJsonPath('data.sections.0.items.1.rule.groups', [$group])->assertJsonPath('data.sections.0.items.1.rule.required', false);
    ($this->live)('Tutoría de 4.º A', '2027-03-12T15:00:00Z', ['groups' => [$group]]);
    ($this->publish)();
    [, $refuerzo, $clase] = array_column($this->school->call('GET', "/courses/{$this->course}")->json('data.sections.0.items'), 'id');

    $seen = fn (): array => array_column($this->school->call('GET', "/learn/courses/{$this->course}")->json('data.sections.0.items'), 'title');
    $calendar = fn (): array => array_column($this->school->call('GET', '/calendar?from=2027-03-01&to=2027-04-01')->assertOk()->json('data'), 'title');
    ($this->as)('ana');
    expect($seen())->toBe(['Para todos', 'Refuerzo de 4.º A', 'Tutoría de 4.º A'])->and($calendar())->toContain('Tutoría de 4.º A');
    $this->school->call('GET', "/learn/courses/{$this->course}/items/$refuerzo")->assertOk();
    ($this->as)('beto');
    expect($seen())->toBe(['Para todos'])->and($calendar())->not->toContain('Tutoría de 4.º A')->and(($this->tabs)()['classes'])->toBeFalse();
    foreach (["/learn/courses/{$this->course}/items/$refuerzo", "/learn/courses/{$this->course}/items/$clase", "/courses/{$this->course}/class/$clase"] as $path) {
        $this->school->call('GET', $path)->assertNotFound();
    }

    // Al docente, la lista de esa clase y el informe solo le piden a quienes la ven
    ($this->as)('docente');
    $this->school->call('GET', "/courses/{$this->course}/attendance/new?class=$clase")->assertOk()->assertJsonCount(1, 'data.students');
    $report = collect($this->school->call('GET', "/courses/{$this->course}/report")->assertOk()->json('data.items'))->keyBy('id');
    expect($report[$refuerzo])->toMatchArray(['done' => 1, 'percent' => 100, 'some' => 1]);
});

it('una familia no ve lo que es de la sección de otro', function (): void {
    $madre = $this->school->person('PARENT', 'madre@ejemplo.test');
    School::asSystem(fn ($db) => $db->table('guardian_links')->insert(['tenant_id' => $this->school->tenant, 'guardian_user_id' => $madre, 'student_user_id' => $this->beto, 'relationship' => 'MADRE', 'verified_at' => now()]));
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    ($this->as)('admin');
    $group = $this->school->call('POST', '/groups', ['name' => '4.º A'])->json('data.id');
    $this->school->call('POST', "/groups/$group/members", ['student_ids' => [$this->ana]])->assertOk();
    ($this->enroll)('ana', 'beto');
    $this->school->call('POST', "/courses/{$this->course}/groups", ['group_id' => $group])->assertOk();
    ($this->as)('docente');
    ($this->add)(['type' => 'TEXT', 'title' => 'Para todos', 'text' => 'x']);
    ($this->add)(['type' => 'TEXT', 'title' => 'Solo de A', 'text' => 'x', 'rule' => ['groups' => [$group]]]);
    ($this->publish)();
    ($this->as)('madre');
    expect(array_column($this->school->call('GET', "/family/{$this->beto}/courses/{$this->course}")->assertOk()->json('data.work'), 'title'))->toBe(['Para todos']);
});

it('el docente les escribe de una vez a quienes no entregaron, y solo a ellos', function (): void {
    ($this->add)(['type' => 'TASK', 'title' => 'Informe', 'graded' => ['text' => 'Escríbelo', 'due_at' => '2027-03-20T15:00:00Z', 'late' => 'NO', 'penalty' => null, 'allow_text' => true, 'allow_file' => false, 'types' => ['PDF'], 'max_files' => 1, 'max_mb' => 5, 'criteria' => [], 'weight' => 10]]);
    ($this->add)(['type' => 'TEXT', 'title' => 'Lectura', 'text' => 'x']);
    ($this->enroll)('ana', 'beto');
    ($this->publish)();
    [$task, $reading] = array_column($this->school->call('GET', "/courses/{$this->course}")->json('data.sections.0.items'), 'id');
    ($this->as)('ana');
    $this->school->call('PUT', "/learn/courses/{$this->course}/tasks/$task", ['text' => 'Mi informe', 'file_ids' => [], 'submit' => true])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/items/$task/missing", ['text' => 'Hola'])->assertForbidden();

    ($this->as)('docente');
    $write = fn (string $item, string $text = 'Todavía estás a tiempo.') => $this->school->call('POST', "/courses/{$this->course}/items/$item/missing", ['text' => $text]);
    $write($task, '')->assertJsonValidationErrorFor('text');
    $write($reading)->assertNotFound();
    $write($task)->assertOk()->assertJsonPath('data.sent', 1);
    // El mismo día no se repite
    $write($task)->assertJsonValidationErrorFor('text');
    $got = fn (string $who): array => School::db()->table('notifications')->where('user_id', $who)->where('payload->title', 'Te falta entregar «Informe»')->pluck('payload')->map(fn ($p): string => json_decode($p)->body)->all();
    expect($got($this->beto))->toBe(['Todavía estás a tiempo.'])->and($got($this->ana))->toBe([]);

    $this->school->person('TEACHER', 'otro@ejemplo.test');
    ($this->as)('otro');
    $write($task)->assertForbidden();
});

it('recordarles a todos avisa una vez a cada quien, aunque se pida dos veces', function (): void {
    ($this->add)(['type' => 'TEXT', 'title' => 'Uno', 'text' => 'x']);
    ($this->enroll)('ana', 'beto');
    ($this->publish)();
    $this->travel(12)->days();
    ($this->as)('docente');
    $told = fn (string $who): int => School::db()->table('notifications')->where('user_id', $who)->where('payload->title', 'Tu docente te espera en «Álgebra»')->count();
    $this->school->call('POST', "/follow-up/{$this->ana}/remind", ['course_id' => $this->course])->assertNoContent();
    $all = fn (array $body) => $this->school->call('POST', '/follow-up/remind', $body);
    $all(['filter' => 'ALL'])->assertJsonValidationErrorFor('filter');
    $all(['filter' => 'AWAY', 'course' => $this->course])->assertOk()->assertJsonPath('data.sent', 1);
    $all(['filter' => 'CALL'])->assertOk()->assertJsonPath('data.sent', 0);
    expect($told($this->ana))->toBe(1)->and($told($this->beto))->toBe(1);
    ($this->as)('ana');
    $all(['filter' => 'CALL'])->assertForbidden();
});
