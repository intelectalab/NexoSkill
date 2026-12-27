<?php

declare(strict_types=1);

use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajeno' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $this->course = $course['id'];
    $this->section = $course['sections'][0]['id'];
    $this->forum = ['text' => 'Opinen', 'attach' => false, 'mode' => 'ONE', 'policy' => 'TEACHER'];
    $this->item = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, 'type' => 'FORUM', 'title' => 'Debate', 'shared' => $this->forum, 'rule' => ['required' => true]])
        ->assertCreated()->json('data.sections.0.items.0.id');
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana, $this->beto]]);
    $this->publish = fn (): TestResponse => $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->save = fn (array $change): TestResponse => $this->school->call('PUT', "/items/{$this->item}", ['section_id' => $this->section, 'title' => 'Debate', 'shared' => [...$this->forum, ...$change]]);
    $this->write = fn (string $body): TestResponse => $this->school->call('POST', "/courses/{$this->course}/forum/{$this->item}", ['key' => (string) Str::uuid(), 'body' => $body, 'file_ids' => []])->assertCreated();
    $this->grades = fn (string $method = 'GET', string $path = '', array $data = []): TestResponse => $this->school->call($method, "/courses/{$this->course}/forum-grades/{$this->item}$path", $data);
    $this->mine = fn (): TestResponse => $this->school->call('GET', "/learn/courses/{$this->course}/forum-grades/{$this->item}");
    ($this->publish)();
});

it('el docente lee lo que escribió cada uno, le pone nota y el alumno la ve con su comentario', function (): void {
    ($this->as)('ana');
    ($this->mine)()->assertOk()->assertJsonPath('data', ['grade' => null, 'waiting' => false, 'feedback' => '']);
    ($this->write)('Estoy de acuerdo');
    ($this->mine)()->assertJsonPath('data.waiting', true);
    ($this->grades)()->assertForbidden();
    ($this->grades)('PUT', "/{$this->ana}", ['grade' => '20'])->assertForbidden();

    ($this->as)('docente');
    ($this->write)('Su docente también escribe');
    $queue = $this->school->call('GET', '/to-grade')->assertJsonCount(1, 'data')->json('data.0');
    expect($queue)->toMatchArray(['kind' => 'FORUM', 'item_id' => $this->item, 'title' => 'Debate'])->and($queue['student']['id'] ?? $queue['student']['first_name'])->not->toBeNull();
    $people = collect(($this->grades)()->assertOk()->json('data.people'))->keyBy('id');
    expect($people)->toHaveCount(2)->and($people[$this->ana])->toMatchArray(['messages' => 1, 'state' => 'REVIEW', 'grade' => null])->and($people[$this->beto])->toMatchArray(['messages' => 0, 'state' => 'NONE']);
    ($this->grades)('GET', "/{$this->ana}")->assertJsonPath('data.messages.0.body', 'Estoy de acuerdo')->assertJsonPath('data.grade', '');
    ($this->grades)('PUT', "/{$this->ana}", ['grade' => '99'])->assertJsonValidationErrorFor('grade');
    ($this->grades)('PUT', "/{$this->ana}", ['grade' => '16', 'feedback' => 'Buen argumento'])->assertOk();
    ($this->grades)('PUT', "/{$this->ana}", ['grade' => '18', 'feedback' => 'Buen argumento'])->assertOk();
    ($this->grades)('PUT', "/{$this->ajeno}", ['grade' => '18'])->assertNotFound();
    $this->school->call('GET', '/to-grade')->assertJsonCount(0, 'data');
    $book = $this->school->call('GET', "/courses/{$this->course}/grades")->json('data');
    expect($book['items'][0])->toMatchArray(['type' => 'FORUM', 'share' => 100])->and(collect($book['students'])->firstWhere('id', $this->ana)['final']['shown'])->toBe('18 de 20');

    // Una nota cambiada a mano en el libro manda sobre esta
    $this->school->call('PUT', "/courses/{$this->course}/grades/{$this->ana}/{$this->item}", ['grade' => '12', 'reason' => 'Copió'])->assertOk();
    ($this->grades)('PUT', "/{$this->ana}", ['grade' => '19'])->assertConflict()->assertJsonPath('code', 'CHANGED_BY_HAND');

    ($this->as)('ana');
    ($this->mine)()->assertJsonPath('data', ['grade' => '12 de 20', 'waiting' => false, 'feedback' => 'Buen argumento']);
    $this->school->call('GET', "/learn/courses/{$this->course}/grades")->assertJsonPath('data.items.0.grade', '12 de 20');
    ($this->as)('ajeno');
    ($this->grades)()->assertForbidden();
});

it('un foro sin nota no entra al libro, y al volver a contarla recupera su peso', function (): void {
    $draft = fn (): array => $this->school->call('GET', "/courses/{$this->course}")->json('data.sections.0.items.0.shared');
    expect($draft())->toMatchArray(['policy' => 'TEACHER', 'weight' => 10]);
    ($this->save)(['weight' => 2000])->assertJsonValidationErrorFor('shared.weight');
    ($this->save)(['weight' => 25])->assertOk();
    expect($draft()['weight'])->toEqual(25);
    ($this->save)(['policy' => 'NONE'])->assertOk();
    expect($draft())->toMatchArray(['policy' => 'NONE', 'weight' => 0]);
    ($this->publish)();
    ($this->grades)()->assertNotFound();
    $this->school->call('GET', "/courses/{$this->course}/grades")->assertJsonCount(0, 'data.items');
    ($this->save)(['weight' => 0])->assertOk();
    expect($draft()['weight'])->toEqual(10);
});

it('un módulo que se abre con nota espera la del foro', function (): void {
    $next = $this->school->call('POST', "/courses/{$this->course}/sections", ['title' => 'Dos'])->json('data.sections.1.id');
    $this->school->call('PUT', "/courses/{$this->course}", ['gates' => [$next => ['with' => 'EARNED', 'percent' => 60]]])->assertOk();
    ($this->publish)();
    $passed = fn (): bool => School::db()->table('section_passes')->where('section_id', $this->section)->where('user_id', $this->ana)->exists();
    ($this->as)('ana');
    ($this->write)('Mi aporte');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertOk();
    expect($passed())->toBeFalse();
    ($this->as)('docente');
    ($this->grades)('PUT', "/{$this->ana}", ['grade' => '15'])->assertOk();
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertOk();
    expect($passed())->toBeTrue();
});
