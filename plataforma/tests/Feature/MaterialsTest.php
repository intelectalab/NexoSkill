<?php

declare(strict_types=1);

use App\Modules\Practice\Domain\Events\PracticeFinished;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Ciencias'])->assertCreated()->json('data');
    [$this->course, $this->section] = [$course['id'], $course['sections'][0]['id']];
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana]]);
    $this->add = fn (array $item) => $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, ...$item]);
    $this->share = fn (array $items, bool $publish = true) => $this->school->call('POST', "/courses/{$this->course}/share", ['section_id' => $this->section, 'items' => $items, 'publish' => $publish]);
    $this->publish = fn () => $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->notices = fn (): array => array_values(array_filter($this->school->call('GET', '/notices')->json('data.items'), fn (array $n): bool => str_contains($n['title'], 'material nuevo')));
});

const TWO = [['type' => 'LABEL', 'title' => 'Para el lunes', 'text' => 'Lean esto antes de clase.'], ['type' => 'LINK', 'title' => 'El ciclo del agua', 'url' => 'https://ejemplo.test/agua']];

it('compartir en un curso al día llega enseguida, con un solo aviso y la marca de nuevo', function (): void {
    ($this->add)(['type' => 'TEXT', 'title' => 'Lectura', 'text' => 'Hola']);
    ($this->publish)();
    ($this->share)(TWO)->assertCreated()->assertJsonPath('shown', true)->assertJsonPath('data.has_changes', false);

    ($this->as)('ana');
    $items = $this->school->call('GET', "/learn/courses/{$this->course}")->assertOk()->json('data.sections.0.items');
    expect(array_column($items, 'title'))->toBe(['Lectura', 'Para el lunes', 'El ciclo del agua'])
        ->and(array_column($items, 'new'))->toBe([false, true, true])
        ->and(($this->notices)())->toHaveCount(1);

    // Al abrirlo deja de ser nuevo; lo demás, a los tres días
    $this->school->call('GET', "/learn/courses/{$this->course}/items/{$items[2]['id']}")->assertOk();
    expect(array_column($this->school->call('GET', "/learn/courses/{$this->course}")->json('data.sections.0.items'), 'new'))->toBe([false, true, false]);
    $this->travel(73)->hours();
    ($this->as)('ana');
    expect(array_column($this->school->call('GET', "/learn/courses/{$this->course}")->json('data.sections.0.items'), 'new'))->toBe([false, false, false]);
});

it('en un borrador, o con otros cambios a medias, no se publica ni se avisa', function (): void {
    School::changesWait();
    ($this->share)(TWO)->assertCreated()->assertJsonPath('shown', false)->assertJsonPath('data.published', null);
    ($this->publish)();
    ($this->add)(['type' => 'TEXT', 'title' => 'A medias', 'text' => 'Falta']);
    ($this->share)([['type' => 'LABEL', 'title' => 'Otro', 'text' => 'Otro']])->assertJsonPath('shown', false)->assertJsonPath('data.has_changes', true);

    ($this->as)('ana');
    expect(array_column($this->school->call('GET', "/learn/courses/{$this->course}")->json('data.sections.0.items'), 'title'))->toBe(['Para el lunes', 'El ciclo del agua'])
        ->and(($this->notices)())->toBe([]);
});

it('si algo falla no se agrega nada y se dice qué fue', function (): void {
    $answer = ($this->share)([...TWO, ['type' => 'DOCUMENT', 'title' => 'Guía', 'file_id' => (string) Str::uuid()]])->assertUnprocessable();
    expect($answer->json('errors.items.0'))->toStartWith('«Guía»: ');
    $this->school->call('GET', "/courses/{$this->course}")->assertJsonPath('data.sections.0.items', []);

    ($this->share)([])->assertJsonValidationErrorFor('items');
    ($this->share)([['type' => 'QUIZ', 'title' => 'Examen']])->assertJsonValidationErrorFor('items.0.type');
});

it('no se comparte en la sección de otro curso ni en un curso ajeno', function (): void {
    $other = $this->school->call('POST', '/courses', ['title' => 'Otro'])->json('data');
    $this->school->call('POST', "/courses/{$this->course}/share", ['section_id' => $other['sections'][0]['id'], 'items' => TWO, 'publish' => true])->assertJsonValidationErrorFor('section_id');

    $this->school->person('TEACHER', 'ajeno@ejemplo.test');
    ($this->as)('ajeno');
    ($this->share)(TWO)->assertForbidden();
    $this->school->call('GET', "/courses/{$this->course}/practice-topics")->assertForbidden();
    $this->school->call('PUT', "/sections/{$this->section}/visibility", ['hidden' => true])->assertForbidden();
    ($this->as)('ana');
    ($this->share)(TWO)->assertForbidden();
});

it('una sección oculta no llega al alumno, y al mostrarla lo suyo es nuevo', function (): void {
    School::changesWait();
    $item = ($this->add)(['type' => 'TEXT', 'title' => 'Lectura', 'text' => 'Hola'])->json('data.sections.0.items.0.id');
    $second = $this->school->call('POST', "/courses/{$this->course}/sections", ['title' => 'Segunda'])->json('data.sections.1.id');
    $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $second, 'type' => 'TEXT', 'title' => 'Otra', 'text' => 'Hola']);
    $this->school->call('PUT', "/sections/{$this->section}/visibility", ['hidden' => true])->assertOk()->assertJsonPath('data.sections.0.hidden', true);
    ($this->publish)();

    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertOk()->assertDontSee('Lectura');
    $this->school->call('GET', "/learn/courses/{$this->course}/items/$item")->assertNotFound();

    ($this->as)('docente');
    $this->school->call('PUT', "/sections/{$this->section}/visibility", ['hidden' => false])->assertJsonPath('data.has_changes', true);
    ($this->publish)();
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertJsonPath('data.sections.0.items.0.new', true)->assertJsonPath('data.sections.1.items.0.new', false);
});

it('un elemento se suelta en otro lugar y en otra sección del mismo curso', function (): void {
    $ids = [];
    foreach (['Uno', 'Dos', 'Tres'] as $title) {
        $ids[$title] = collect(($this->add)(['type' => 'TEXT', 'title' => $title, 'text' => 'x'])->json('data.sections.0.items'))->firstWhere('title', $title)['id'];
    }
    $second = $this->school->call('POST', "/courses/{$this->course}/sections", ['title' => 'Segunda'])->json('data.sections.1.id');
    $move = fn (string $title, string $section, int $at) => $this->school->call('POST', "/items/{$ids[$title]}/move", ['section_id' => $section, 'position' => $at]);
    $titles = fn ($answer): array => array_map(fn (array $s): array => array_column($s['items'], 'title'), $answer->assertOk()->json('data.sections'));

    expect($titles($move('Tres', $this->section, 0)))->toBe([['Tres', 'Uno', 'Dos'], []])
        ->and($titles($move('Uno', $second, 5)))->toBe([['Tres', 'Dos'], ['Uno']])
        ->and($titles($move('Tres', $second, 1)))->toBe([['Dos'], ['Uno', 'Tres']]);

    $other = $this->school->call('POST', '/courses', ['title' => 'Otro'])->json('data.sections.0.id');
    $move('Uno', $other, 0)->assertJsonValidationErrorFor('section_id');
});

it('la práctica por niveles se completa al practicar ese tema en ese nivel', function (): void {
    $bank = $this->school->call('GET', "/courses/{$this->course}/bank")->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'Vida', 'title' => 'Células', 'before' => []])->json('topic_id');
    $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single', ['level' => 2]))->assertCreated();
    $this->school->call('GET', "/courses/{$this->course}/practice-topics")->assertJsonPath('data', [['id' => $topic, 'unit' => 'Vida', 'title' => 'Células', 'path' => 'Vida › Células', 'levels' => [2]]])->assertJsonPath('without_level', 0);

    ($this->add)(['type' => 'PRACTICE', 'title' => 'P', 'topic_id' => $topic, 'level' => 4])->assertJsonValidationErrorFor('level');
    ($this->add)(['type' => 'PRACTICE', 'title' => 'P'])->assertJsonValidationErrors(['topic_id', 'level']);
    ($this->add)(['type' => 'PRACTICE', 'title' => 'Practica células', 'topic_id' => $topic, 'level' => 2])->assertCreated()->assertJsonPath('data.sections.0.items.0.practice.topic', 'Células');
    ($this->publish)();

    ($this->as)('ana');
    $see = fn () => $this->school->call('GET', "/learn/courses/{$this->course}")->assertOk();
    $item = $see()->assertJsonPath('data.progress', 0)->json('data.sections.0.items.0.id');
    // Abrirla no la completa
    $this->school->call('GET', "/learn/courses/{$this->course}/items/$item")->assertOk()->assertJsonPath('data.content.practice.level', 2);
    $see()->assertJsonPath('data.progress', 0);

    $p = $this->school->call('POST', '/practice/sessions', ['topic_id' => $topic, 'level' => 2])->assertOk()->json('data');
    $this->school->call('POST', "/practice/sessions/{$p['id']}/questions/{$p['questions'][0]['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($p['questions'][0]['prompt']['options'], 'Lima')]])->assertOk();
    $see()->assertJsonPath('data.progress', 100);
    event(new PracticeFinished($this->ana, $topic, 2));
    $see()->assertJsonPath('data.progress', 100);
});

it('el certificado puede ir más de una vez, no cuenta para el avance y se borra como los demás', function (): void {
    ($this->add)(['type' => 'TEXT', 'title' => 'Lectura', 'text' => 'Hola']);
    $id = ($this->add)(['type' => 'CERTIFICATE', 'title' => 'Tu certificado'])->assertCreated()->json('data.sections.0.items.1.id');
    ($this->add)(['type' => 'CERTIFICATE', 'title' => 'Otro'])->assertCreated();
    ($this->publish)();

    $this->school->call('PUT', "/courses/{$this->course}/certificates", ['is_enabled' => true, 'needs_pass' => false])->assertOk();

    ($this->as)('ana');
    $items = $this->school->call('GET', "/learn/courses/{$this->course}")->assertJsonPath('data.sections.0.items.1.required', false)->json('data.sections.0.items');
    // Mirar lo que falta no es recibirlo
    $this->school->call('GET', "/learn/courses/{$this->course}/items/$id")->assertOk()->assertJsonPath('data.done', false);
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertJsonPath('data.sections.0.items.1.done', false);
    $this->school->call('GET', "/learn/courses/{$this->course}/items/{$items[0]['id']}")->assertOk();
    $this->school->call('GET', "/learn/courses/{$this->course}")->assertJsonPath('data.progress', 100)->assertJsonPath('data.sections.0.items.1.done', true)->assertJsonPath('data.teachers.0', fn (string $name): bool => $name !== '');

    ($this->as)('docente');
    $this->school->call('DELETE', "/items/$id")->assertOk()->assertJsonCount(2, 'data.sections.0.items');
});

it('al docente se le dicen los tipos que más usa', function (): void {
    foreach (['LABEL', 'TEXT', 'TEXT'] as $type) {
        ($this->add)(['type' => $type, 'title' => 'x', 'text' => 'x']);
    }
    $this->school->call('GET', "/courses/{$this->course}")->assertJsonPath('data.frequent', ['TEXT', 'LABEL']);
});
