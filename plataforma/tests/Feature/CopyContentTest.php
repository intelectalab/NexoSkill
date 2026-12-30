<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->travelTo('2027-03-10 17:00:00');
    $this->school = new School($this);
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->course = fn (string $title, array $settings = []): array => tap($this->school->call('POST', '/courses', ['title' => $title])->assertCreated()->json('data'),
        fn (array $c) => $settings === [] || $this->school->call('PUT', "/courses/{$c['id']}", $settings)->assertOk());
    $this->add = fn (array $course, array $item): array => collect($this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], ...$item])->assertCreated()->json('data.sections.0.items'))->last();
    $this->titles = fn (array $draft): array => array_map(fn (array $s): array => [$s['title'], array_column($s['items'], 'title')], $draft['sections']);
    /** Una pregunta publicada en el banco del curso, o en el general. */
    $this->question = function (?string $course, string $stem): string {
        $bank = $this->school->call('GET', $course === null ? '/bank' : "/courses/$course/bank")->assertOk()->json('data');
        $topic = $bank['topics'][1]['id'] ?? $this->school->call('POST', "/banks/{$bank['id']}/topics", ['unit' => 'Unidad', 'title' => 'Tema', 'concept' => ''])->assertCreated()->json('topic_id');

        return $this->school->call('POST', "/banks/{$bank['id']}/questions", [...question($topic, 'tf'), 'level' => 1, 'stem' => $stem])->assertCreated()->json('data.id');
    };
    $this->quiz = fn (string ...$ids): array => ['type' => 'QUIZ', 'title' => 'Prueba', 'graded' => ['questions' => array_map(fn (string $id): array => ['id' => $id, 'points' => 2], $ids),
        'minutes' => 30, 'attempts' => 2, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', 'weight' => 3]];
    $this->task = fn (string $due): array => ['type' => 'TASK', 'title' => 'Molde', 'graded' => ['text' => 'Dibuja', 'due_at' => $due, 'late' => 'YES', 'allow_text' => true, 'allow_file' => false, 'max_files' => 1, 'max_mb' => 10]];
});

it('duplica un elemento debajo del original, con sus ajustes y su condición, y sin lo de los alumnos', function (): void {
    School::changesWait();
    $course = ($this->course)('Costura');
    $page = ($this->add)($course, ['type' => 'TEXT', 'title' => 'Telas', 'text' => '**Algodón**']);
    $quiz = ($this->add)($course, [...($this->quiz)(($this->question)($course['id'], '¿Encoge?')), 'rule' => ['after' => $page['id'], 'required' => false]]);
    $task = ($this->add)($course, ($this->task)('2027-03-20T15:00:00Z'));
    $this->school->call('PUT', "/courses/{$course['id']}/weights", ['mode' => 'GROUPED', 'pending' => 'ZERO', 'round' => true, 'scale_id' => null, 'groups' => [['id' => 'n1', 'name' => 'Todo', 'weight' => 100, 'drop_lowest' => 0]],
        'items' => array_map(fn (string $id): array => ['id' => $id, 'weight' => 5, 'group' => 'n1'], [$quiz['id'], $task['id']])])->assertOk();
    $student = $this->school->person(email: 'ana@ejemplo.test');
    $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$student]])->assertOk();
    $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
    $this->school->call('DELETE', '/session');
    $this->school->signIn('ana@ejemplo.test')->assertOk();
    $this->school->call('GET', "/learn/courses/{$course['id']}/items/{$page['id']}")->assertOk();
    $this->school->call('POST', "/learn/courses/{$course['id']}/items/{$task['id']}/task", ['text' => 'Mi molde']);
    $this->school->call('DELETE', '/session');
    $this->school->signIn('docente@ejemplo.test')->assertOk();

    $draft = $this->school->call('POST', "/items/{$quiz['id']}/copy")->assertCreated()->assertJsonPath('data.has_changes', true)->json('data');
    expect(($this->titles)($draft))->toBe([['Módulo 1', ['Telas', 'Prueba', 'Prueba (copia)', 'Molde']]]);
    $copy = $draft['sections'][0]['items'][2];
    expect($copy['graded'])->toEqual([...$quiz['graded'], 'weight' => 5])->and($copy['rule'])->toMatchArray(['after' => $page['id'], 'required' => false]);
    $groups = $this->school->call('GET', "/courses/{$course['id']}/weights")->json('data.items');
    expect(array_unique(array_column($groups, 'group')))->toHaveCount(1);

    $copied = $this->school->call('POST', "/items/{$task['id']}/copy")->assertCreated()->json('data.sections.0.items.4.id');
    expect(School::db()->table('task_submissions')->where('activity_id', $copied)->count())->toBe(0);
});

it('duplica una sección entera y lo que esperaba dentro espera a su copia', function (): void {
    $course = ($this->course)('Costura');
    $page = ($this->add)($course, ['type' => 'TEXT', 'title' => 'Telas', 'text' => 'Algodón']);
    ($this->add)($course, ['type' => 'TEXT', 'title' => 'Hilos', 'text' => 'Seda', 'rule' => ['after' => $page['id'], 'visible' => false]]);
    ($this->add)($course, ['type' => 'CERTIFICATE', 'title' => 'Certificado']);
    $this->school->call('POST', "/courses/{$course['id']}/sections", ['title' => 'Módulo 2'])->assertCreated();

    $draft = $this->school->call('POST', "/sections/{$course['sections'][0]['id']}/copy")->assertCreated()->json('data');
    expect(($this->titles)($draft))->toBe([['Módulo 1', ['Telas', 'Hilos', 'Certificado']], ['Módulo 1 (copia)', ['Telas', 'Hilos', 'Certificado']], ['Módulo 2', []]]);
    [$telas, $hilos] = $draft['sections'][1]['items'];
    expect($hilos['rule'])->toMatchArray(['after' => $telas['id'], 'visible' => false])->and($telas['id'])->not->toBe($page['id']);
    // Un curso da varios certificados: el elemento se duplica como los demás y se elige cuál muestra cada uno
    $draft = $this->school->call('POST', "/items/{$draft['sections'][0]['items'][2]['id']}/copy")->assertCreated()->json('data');
    expect(array_column($draft['sections'][0]['items'], 'title'))->toBe(['Telas', 'Hilos', 'Certificado', 'Certificado (copia)']);
});

it('una sección se suelta en su lugar con un solo pedido', function (): void {
    $course = ($this->course)('Costura');
    foreach (['Módulo 2', 'Módulo 3'] as $title) {
        $draft = $this->school->call('POST', "/courses/{$course['id']}/sections", ['title' => $title])->json('data');
    }
    $moved = $this->school->call('POST', "/sections/{$draft['sections'][2]['id']}/move", ['position' => 0])->assertOk()->json('data');
    expect(array_column($moved['sections'], 'title'))->toBe(['Módulo 3', 'Módulo 1', 'Módulo 2']);
    $moved = $this->school->call('POST', "/sections/{$moved['sections'][0]['id']}/move", ['position' => 9])->assertOk()->json('data');
    expect(array_column($moved['sections'], 'title'))->toBe(['Módulo 1', 'Módulo 2', 'Módulo 3']);
    $this->school->call('POST', "/sections/{$moved['sections'][0]['id']}/move", ['position' => -1])->assertJsonValidationErrorFor('position');
});

it('trae de otro curso con sus preguntas, una sola vez, y deja atrás las fechas que ya pasaron', function (): void {
    $from = ($this->course)('Marzo', ['starts_on' => '2027-02-01']);
    $to = ($this->course)('Abril', ['starts_on' => '2027-02-15']);
    $general = ($this->question)(null, 'General');
    $own = ($this->question)($from['id'], 'Propia');
    $page = ($this->add)($from, ['type' => 'TEXT', 'title' => 'Telas', 'text' => 'Algodón']);
    $quiz = ($this->add)($from, [...($this->quiz)($general, $own), 'rule' => ['after' => $page['id']]]);
    $old = ($this->add)($from, ($this->task)('2027-02-10T15:00:00Z'));
    $next = ($this->add)($from, ['type' => 'TASK', ...($this->task)('2027-03-01T15:00:00Z'), 'title' => 'Vestido']);
    $body = ['from' => $from['id'], 'section_id' => $to['sections'][0]['id'], 'items' => [$next['id'], $quiz['id'], $old['id']]];

    $items = $this->school->call('POST', "/courses/{$to['id']}/bring", $body)->assertCreated()->json('data.sections.0.items');
    // En el orden que tenían, y sin la condición sobre algo que no vino
    expect(array_column($items, 'title'))->toBe(['Prueba', 'Molde', 'Vestido'])
        ->and($items[0]['rule']['after'])->toBeNull()
        ->and($items[1]['graded']['due_at'])->toBeNull()
        ->and(strtotime($items[2]['graded']['due_at']))->toBe(strtotime('2027-03-15T15:00:00Z'));
    $asked = array_column($items[0]['graded']['questions'], 'id');
    expect($asked[0])->toBe($general)->and($asked[1])->not->toBe($own);

    $again = $this->school->call('POST', "/courses/{$to['id']}/bring", [...$body, 'items' => [$page['id'], $quiz['id']]])->assertCreated()->json('data.sections.0.items');
    expect(array_column($again[4]['graded']['questions'], 'id'))->toBe($asked)->and($again[4]['rule']['after'])->toBe($again[3]['id']);
    $this->school->call('GET', "/courses/{$to['id']}/bank")->assertJsonCount(2, 'data.topics')->assertJsonPath('data.topics.1.path', 'Unidad › Tema')->assertJsonPath('data.topics.1.questions', 1);
    $this->school->call('POST', "/courses/{$to['id']}/publish")->assertOk();
});

it('trae una práctica con su tema entero', function (): void {
    [$from, $to] = [($this->course)('Marzo'), ($this->course)('Abril')];
    ($this->question)($from['id'], 'Una');
    ($this->question)($from['id'], 'Otra');
    $topic = $this->school->call('GET', "/courses/{$from['id']}/bank")->json('data.topics.1.id');
    $practice = ($this->add)($from, ['type' => 'PRACTICE', 'title' => 'Practica', 'topic_id' => $topic, 'level' => 1]);
    $brought = $this->school->call('POST', "/courses/{$to['id']}/bring", ['from' => $from['id'], 'section_id' => $to['sections'][0]['id'], 'items' => [$practice['id']]])->assertCreated()->json('data.sections.0.items.0.practice');
    expect($brought)->toMatchArray(['topic' => 'Tema', 'level' => 1])->and($brought['topic_id'])->not->toBe($topic);
    $this->school->call('GET', "/courses/{$to['id']}/bank")->assertJsonPath('data.topics.0.all', 2)->assertJsonPath('data.topics.1.questions', 2);
});

it('solo trae de un curso que dicta, y a kinder solo lo que va en kinder', function (): void {
    $mine = ($this->course)('Mío');
    $page = ($this->add)($mine, ['type' => 'LINK', 'title' => 'Afuera', 'url' => 'https://ejemplo.test']);
    $kinder = ($this->course)('Patitos', ['level' => 'KINDER']);
    $body = fn (array $to): array => ['from' => $mine['id'], 'section_id' => $to['sections'][0]['id'], 'items' => [$page['id']]];
    $this->school->call('POST', "/courses/{$kinder['id']}/bring", $body($kinder))->assertJsonValidationErrorFor('items')->assertSee('kinder');
    $this->school->call('POST', "/courses/{$mine['id']}/bring", $body($mine))->assertJsonValidationErrorFor('from');

    $this->school->person('TEACHER', 'otro@ejemplo.test');
    $this->school->call('DELETE', '/session');
    $this->school->signIn('otro@ejemplo.test')->assertOk();
    $theirs = ($this->course)('Suyo');
    $this->school->call('POST', "/courses/{$theirs['id']}/bring", $body($theirs))->assertForbidden();
    $this->school->call('POST', "/items/{$page['id']}/copy")->assertForbidden();
    $this->school->call('POST', "/sections/{$mine['sections'][0]['id']}/copy")->assertForbidden();
    expect($this->school->call('GET', "/courses/{$theirs['id']}")->json('data.sections.0.items'))->toBe([]);
});
