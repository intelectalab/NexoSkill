<?php

declare(strict_types=1);

use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->topic = fn (string $bank, string $title): string => $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'Unidad', 'title' => $title, 'before' => []])->assertCreated()->json('topic_id');
    $this->ask = fn (string $bank, string $topic, int $level = 1): string => $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single', ['level' => $level]))->assertCreated()->json('data.id');
    $this->course = function (string $title, array $over = []): string {
        $id = $this->school->call('POST', '/courses', ['title' => $title, ...$over])->assertCreated()->json('data.id');
        $this->school->call('POST', "/courses/$id/participants", ['student_ids' => [$this->ana]]);
        $this->school->call('POST', "/courses/$id/publish")->assertOk();

        return $id;
    };
    $this->bankOf = fn (string $course): string => $this->school->call('GET', "/courses/$course/bank")->json('data.id');
    $this->mock = fn (string $course, string $topic, array $over = []) => $this->school->call('POST', '/mocks', [
        'title' => 'Medio curso', 'instructions' => '', 'course_id' => $course, 'penalty' => 0, 'pass' => null, 'minutes' => 30, 'attempts' => 1, 'opens_at' => null, 'closes_at' => null,
        'answers' => 'END', 'show_rank' => true, 'publish' => true, 'areas' => [['name' => 'Todo', 'topics' => [$topic], 'level' => 'ANY', 'count' => 1, 'points' => 1, 'questions' => []]], ...$over,
    ]);
    $this->tabs = fn (string $course): array => array_intersect_key($this->school->call('GET', "/learn/courses/$course")->assertOk()->json('data'), ['practice' => 1, 'mocks' => 1, 'mode' => 1]);
});

it('Practicar y Simulacros aparecen en el curso solo cuando tienen algo, y el docente los puede quitar', function (): void {
    $course = ($this->course)('Historia');
    ($this->as)('ana');
    expect(($this->tabs)($course))->toBe(['mode' => 'GUIDED', 'practice' => false, 'mocks' => false]);

    ($this->as)('docente');
    $bank = ($this->bankOf)($course);
    $topic = ($this->topic)($bank, 'Incas');
    ($this->ask)($bank, $topic);
    ($this->mock)($course, $topic)->assertCreated();
    ($this->as)('ana');
    expect(($this->tabs)($course))->toMatchArray(['practice' => true, 'mocks' => true]);

    // Sin publicar de nuevo: rige apenas se guarda
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/$course", ['has_practice' => false, 'has_mocks' => false])->assertOk();
    ($this->as)('ana');
    expect(($this->tabs)($course))->toMatchArray(['practice' => false, 'mocks' => false]);
    $this->school->call('GET', "/practice?course=$course")->assertNotFound();
    $this->school->call('GET', "/mocks?course=$course")->assertJsonPath('data.mocks', []);
    // Mi ruta tampoco lo propone
    $this->school->call('GET', '/practice')->assertJsonPath('data.topics', []);
});

it('cada curso muestra sus temas, sus errores y sus simulacros; Mi ruta reúne los de todos', function (): void {
    [$history, $music] = [($this->course)('Historia'), ($this->course)('Música')];
    $general = $this->school->call('GET', '/bank')->json('data.id');
    $loose = ($this->topic)($general, 'Capitales');
    ($this->ask)($general, $loose);
    $this->school->call('PUT', "/topics/$loose/practice", ['open' => true])->assertOk();
    foreach (['Incas' => $history, 'Notas' => $music] as $title => $course) {
        $bank = ($this->bankOf)($course);
        $topic[$title] = ($this->topic)($bank, $title);
        $question[$title] = ($this->ask)($bank, $topic[$title]);
        ($this->mock)($course, $topic[$title], ['title' => "De $title"])->assertCreated()->assertJsonCount(1, 'data.mocks');
    }

    ($this->as)('ana');
    $titles = fn (string $query): array => array_column($this->school->call('GET', "/practice$query")->assertOk()->json('data.topics'), 'title');
    expect($titles("?course=$history"))->toBe(['Incas', 'Capitales'])->and($titles("?course=$music"))->toBe(['Notas', 'Capitales'])
        ->and($titles(''))->toEqualCanonicalizing(['Incas', 'Notas', 'Capitales']);
    $this->school->call('GET', "/mocks?course=$history")->assertJsonCount(1, 'data.mocks')->assertJsonPath('data.mocks.0.title', 'De Incas')->assertJsonPath('data.mocks.0.course_id', $history);
    $this->school->call('GET', '/mocks')->assertJsonCount(2, 'data.mocks');

    foreach ($topic as $id) {
        $p = $this->school->call('POST', '/practice/sessions', ['topic_id' => $id, 'level' => 1])->json('data');
        foreach (['Cusco', 'Puno'] as $wrong) {
            $this->school->call('POST', "/practice/sessions/{$p['id']}/questions/{$p['questions'][0]['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($p['questions'][0]['prompt']['options'], $wrong)]])->assertOk();
        }
    }
    $this->school->call('GET', '/practice/errors')->assertJsonCount(2, 'data');
    $this->school->call('GET', "/practice/errors?course=$history")->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $question['Incas']);
    $this->school->call('GET', "/practice?course=$history")->assertJsonPath('data.errors', 1);
    $this->school->call('POST', "/practice/errors/sessions?course=$history")->assertOk()->assertJsonCount(1, 'data.questions');
    // Un curso ajeno no se puede pedir
    $this->school->call('GET', '/practice/errors?course='.Str::uuid())->assertNotFound();
});

it('un simulacro siempre es de un curso, y al duplicar el curso se copia con las preguntas de su banco', function (): void {
    $course = ($this->course)('Historia', ['starts_on' => '2027-01-01']);
    $bank = ($this->bankOf)($course);
    $topic = ($this->topic)($bank, 'Incas');
    $question = ($this->ask)($bank, $topic);
    ($this->mock)($course, $topic, ['course_id' => null])->assertJsonValidationErrorFor('course_id');
    ($this->mock)($course, $topic, ['opens_at' => '2027-01-10T14:00:00Z', 'closes_at' => '2027-01-10T16:00:00Z',
        'areas' => [['name' => 'Todo', 'topics' => [], 'level' => 'ANY', 'count' => 1, 'points' => 1, 'questions' => [$question]]]])->assertCreated();

    $copy = $this->school->call('POST', "/courses/$course/copy", ['title' => 'Historia 2', 'starts_on' => '2027-01-08'])->assertCreated()->json('data.id');
    $mocks = $this->school->call('GET', "/mocks/manage?course=$copy")->assertOk()->json('data.mocks');
    expect($mocks)->toHaveCount(1)->and($mocks[0])->toMatchArray(['title' => 'Medio curso', 'taken' => 0, 'status' => 'PUBLISHED'])
        ->and($mocks[0]['opens_at'])->toContain('2027-01-17')->and($mocks[0]['areas'][0]['questions'][0]['id'])->not->toBe($question);
    $this->school->call('GET', "/mocks/manage?course=$course")->assertJsonCount(1, 'data.mocks');
});

it('al curso de todos entra también quien se registra después, y no los docentes', function (): void {
    $course = ($this->course)('Simulacros', ['mode' => 'MOCKS']);
    School::db()->table('courses')->where('id', $course)->update(['everyone' => true]);
    $late = $this->school->person(email: 'tarde@ejemplo.test');
    $staff = $this->school->person('TEACHER', 'nueva@ejemplo.test');
    $in = School::db()->table('enrollments')->where('course_id', $course)->pluck('student_id')->all();
    expect($in)->toContain($late)->not->toContain($staff);
    ($this->as)('tarde');
    $this->school->call('GET', '/learn/courses')->assertJsonPath('data.0.mode', 'MOCKS');
});
