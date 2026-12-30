<?php

declare(strict_types=1);

use App\Modules\Practice\Domain\Placement;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->category = fn (string $title, ?string $parent = null, ?string $bank = null): string => $this->school->call('POST', '/banks/'.($bank ?? $this->bank).'/topics', ['title' => $title, 'parent' => $parent])->assertCreated()->json('topic_id');
    $this->make = fn (string $topic, int $level = 2, ?string $bank = null): string => $this->school->call('POST', '/banks/'.($bank ?? $this->bank).'/questions', question($topic, 'single', ['level' => $level]))->assertCreated()->json('data.id');
    $this->open = fn (string $topic, bool $open = true): TestResponse => $this->school->call('PUT', "/topics/$topic/practice", ['open' => $open]);
    $this->titles = fn (): array => array_column($this->school->call('GET', '/practice')->assertOk()->json('data.topics'), 'title');
    $this->begin = fn (string $topic, int $level = 2): TestResponse => $this->school->call('POST', '/practice/sessions', ['topic_id' => $topic, 'level' => $level]);
    $this->course = function (string $title): array {
        $id = $this->school->call('POST', '/courses', ['title' => $title])->json('data.id');
        $this->school->call('POST', "/courses/$id/participants", ['student_ids' => [$this->ana]]);

        return [$id, $this->school->call('GET', "/courses/$id")->json('data.sections.0.id')];
    };
});

it('una categoría del banco general nace cerrada: no sale ni se practica aunque se sepa su id', function (): void {
    $topic = ($this->category)('Ecuaciones');
    foreach (range(1, 5) as $n) {
        ($this->make)($topic, $n);
    }
    $this->school->call('GET', '/bank')->assertJsonPath('data.can_open', true)->assertJsonPath('data.topics.0.practice_open', false);
    // Quien arma un curso sí la ve, para elegirla
    [$course] = ($this->course)('Álgebra');
    $this->school->call('GET', "/courses/$course/practice-topics")->assertJsonPath('data.0.id', $topic);

    ($this->as)('ana');
    expect(($this->titles)())->toBe([]);
    ($this->begin)($topic)->assertConflict()->assertJsonPath('code', 'NOTHING_TO_PRACTICE');
    $this->school->call('POST', "/practice/topics/$topic/level")->assertConflict();
    $this->school->call('PUT', "/practice/topics/$topic")->assertNotFound();
    // Ni puede abrirla
    ($this->open)($topic)->assertForbidden();
});

it('abierta, la encuentra y la practica sin estar en ningún curso, y lo que falla queda en sus errores', function (): void {
    $topic = ($this->category)('Ecuaciones');
    $question = ($this->make)($topic);
    ($this->open)($topic)->assertOk()->assertJsonPath('data.topics.0.practice_open', true);

    ($this->as)('ana');
    expect($this->school->call('GET', '/practice')->json('data.topics.0'))->toMatchArray(['id' => $topic, 'course' => null, 'mine' => false, 'questions' => 1, 'test' => false, 'proposed' => null]);
    $p = ($this->begin)($topic)->assertOk()->json('data');
    $q = $p['questions'][0];
    foreach (['Cusco', 'Puno'] as $wrong) {
        $this->school->call('POST', "/practice/sessions/{$p['id']}/questions/{$q['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($q['prompt']['options'], $wrong)]])->assertOk();
    }
    $this->school->call('GET', '/practice/errors')->assertJsonPath('data.0.id', $question);
    $this->school->call('PUT', "/practice/topics/$topic")->assertJsonPath('data.topics.0.added', true);

    // Cerrarla corta lo nuevo y guarda lo hecho
    ($this->as)('docente');
    ($this->open)($topic, false)->assertOk()->assertJsonPath('data.topics.0.practice_open', false);
    ($this->as)('ana');
    expect(($this->titles)())->toBe([]);
    ($this->begin)($topic)->assertConflict();
    $this->school->call('POST', '/practice/errors/sessions')->assertConflict();
    $this->school->call('GET', "/practice/sessions/{$p['id']}")->assertOk();
    $this->school->call('GET', '/practice/history')->assertJsonPath('data.0.id', $p['id']);

    // Al volver a abrirla, todo sigue donde estaba
    ($this->as)('docente');
    ($this->open)($topic)->assertOk();
    ($this->as)('ana');
    $this->school->call('GET', '/practice')->assertJsonPath('data.errors', 1)->assertJsonPath('data.topics.0.state', 'REVIEW')->assertJsonPath('data.topics.0.added', true);
});

it('quien deja a medias una práctica la termina aunque cierren la categoría', function (): void {
    $topic = ($this->category)('Ecuaciones');
    ($this->make)($topic);
    ($this->open)($topic);
    ($this->as)('ana');
    $p = ($this->begin)($topic)->json('data');
    ($this->as)('docente');
    ($this->open)($topic, false);
    ($this->as)('ana');
    $this->school->call('POST', "/practice/sessions/{$p['id']}/questions/{$p['questions'][0]['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($p['questions'][0]['prompt']['options'], 'Lima')]])
        ->assertOk()->assertJsonPath('data.finished', true);
});

it('abre también las que tiene dentro; una nueva nace cerrada y cada una se cierra aparte', function (): void {
    $maths = ($this->category)('Matemática');
    $algebra = ($this->category)('Álgebra', $maths);
    $exam = ($this->category)('Examen final', $maths);
    ($this->open)($maths)->assertOk();
    ($this->open)($exam, false)->assertOk();
    $new = ($this->category)('Geometría', $maths);
    $open = fn (): array => collect($this->school->call('GET', '/bank')->json('data.topics'))->pluck('practice_open', 'title')->sortKeys()->all();
    expect($open())->toEqual(['Examen final' => false, 'Geometría' => false, 'Matemática' => true, 'Álgebra' => true]);
    foreach ([$algebra, $exam, $new] as $topic) {
        ($this->make)($topic);
    }
    ($this->as)('ana');
    expect(($this->titles)())->toBe(['Álgebra']);
});

it('la abre quien la creó o la administración, y solo en el banco general', function (): void {
    $topic = ($this->category)('Ecuaciones');
    [$course] = ($this->course)('Álgebra');
    $bank = $this->school->call('GET', "/courses/$course/bank")->assertJsonPath('data.can_open', false)->json('data.id');
    ($this->open)(($this->category)('Del curso', bank: $bank))->assertConflict();
    ($this->as)('otro');
    ($this->open)($topic)->assertForbidden();
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    ($this->as)('admin');
    ($this->open)($topic)->assertOk()->assertJsonPath('data.topics.0.practice_open', true);
});

it('dice cuántas están en un cuestionario con nota o en un simulacro, sin impedir abrirla', function (): void {
    $topic = ($this->category)('Ecuaciones');
    [$quiz, $mock] = [($this->make)($topic), ($this->make)($topic)];
    ($this->make)($topic);
    [$course, $section] = ($this->course)('Álgebra');
    $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'QUIZ', 'title' => 'Examen', 'rule' => [], 'graded' => [
        'questions' => [['id' => $quiz, 'points' => 2]], 'minutes' => 30, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END']])->assertCreated();
    $this->school->call('POST', '/mocks', ['course_id' => $course, 'title' => 'Simulacro', 'instructions' => '', 'minutes' => 30, 'penalty' => 0, 'pass' => null, 'attempts' => null, 'opens_at' => null, 'closes_at' => null,
        'answers' => 'END', 'show_rank' => true, 'publish' => true, 'areas' => [['name' => 'Todo', 'topics' => [], 'level' => 'ANY', 'count' => 1, 'points' => 1, 'questions' => [$mock]]]])->assertCreated();
    $this->school->call('GET', '/bank')->assertJsonPath('data.topics.0.tested', 2)->assertJsonPath('data.topics.0.no_level', 0);
    School::asSystem(fn ($db) => $db->table('questions')->where('id', $mock)->update(['complexity_level' => null]));
    $this->school->call('GET', '/bank')->assertJsonPath('data.topics.0.no_level', 1);
    School::asSystem(fn ($db) => $db->table('questions')->where('id', $mock)->update(['complexity_level' => 1]));
    ($this->open)($topic)->assertOk()->assertJsonPath('data.topics.0.tested', 2);
    ($this->as)('ana');
    // La del cuestionario con nota no sale al practicar, aunque su categoría esté abierta
    $this->school->call('GET', '/practice')->assertJsonPath('data.topics.0.questions', 2);
});

it('de una cerrada, en el curso solo se practica lo que el docente trajo o mandó practicar', function (): void {
    [$one, $two] = [($this->category)('Ecuaciones'), ($this->category)('Fracciones')];
    $brought = ($this->make)($one);
    ($this->make)($one);
    ($this->make)($two);
    [$course, $section] = ($this->course)('Álgebra');
    $this->school->call('POST', "/courses/$course/bank/questions", ['question_ids' => [$brought]])->assertNoContent();
    $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'PRACTICE', 'title' => 'Practica', 'topic_id' => $two, 'level' => 2])->assertCreated();
    $this->school->call('POST', "/courses/$course/publish")->assertOk();

    ($this->as)('ana');
    expect(array_map(fn (array $t): array => [$t['title'], $t['questions'], $t['course']], $this->school->call('GET', '/practice')->json('data.topics')))->toBe([['Ecuaciones', 1, 'Álgebra'], ['Fracciones', 1, 'Álgebra']]);
    ($this->begin)($two)->assertOk();
});

it('la prueba de nivel de un tema suelto propone por cuál empezar', function (): void {
    $topic = ($this->category)('Ecuaciones');
    foreach ([1, 1, 2, 3, 4, 5] as $level) {
        ($this->make)($topic, $level);
    }
    ($this->open)($topic);
    ($this->as)('ana');
    $this->school->call('GET', '/practice')->assertJsonPath('data.topics.0.test', true)->assertJsonPath('data.topics.0.next', 1);
    $step = $this->school->call('POST', "/practice/topics/$topic/level")->assertOk()->assertJsonPath('data.topic', 'Ecuaciones')->assertJsonPath('data.total', 5)->assertDontSee(EXPLANATION)->json('data');
    // Volver a entrar sigue la misma
    $this->school->call('POST', "/practice/topics/$topic/level")->assertJsonPath('data.id', $step['id']);
    foreach (['Lima', 'Lima', 'Cusco', 'Lima', 'Cusco'] as $text) {
        $q = $step['question'];
        $step = $this->school->call('POST', "/practice/level/{$step['id']}/questions/{$q['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($q['prompt']['options'], $text)]])->assertOk()->json('data');
    }
    expect($step['result'])->toBe(['right' => 3, 'difficulty' => 'MIDDLE', 'level' => 3]);
    expect($this->school->call('GET', '/practice')->json('data.topics.0'))->toMatchArray(['next' => 3, 'proposed' => 3, 'test' => false, 'state' => 'NONE']);
    $this->school->call('POST', "/practice/topics/$topic/level")->assertConflict()->assertJsonPath('code', 'TOO_SOON');

    $this->school->person(email: 'beto@ejemplo.test');
    ($this->as)('beto');
    $this->school->call('POST', "/practice/level/{$step['id']}/questions/".Str::uuid(), ['key' => (string) Str::uuid(), 'response' => []])->assertNotFound();
});

it('propone el nivel entre los que tiene el tema', function (int $right, array $levels, int $level): void {
    expect(Placement::level($right, $levels))->toBe($level);
})->with([[0, [2, 4], 2], [3, [2, 4], 2], [3, [1, 2, 4], 2], [5, [1, 2, 4], 4]]);

it('en kinder no se abre nada para practicar', function (): void {
    $topic = ($this->category)('Colores');
    ($this->make)($topic);
    ($this->open)($topic)->assertOk();
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'KINDER']);
    $this->school->call('GET', '/bank')->assertJsonPath('data.can_open', false);
    ($this->open)($topic)->assertConflict();
    ($this->as)('ana');
    expect(($this->titles)())->toBe([]);
    ($this->begin)($topic)->assertConflict();
});

it('la base misma no deja al alumno leer una categoría cerrada', function (): void {
    [$closed, $open] = [($this->category)('Examen final'), ($this->category)('Ecuaciones')];
    ($this->open)($open)->assertOk();
    $seen = fn (string $role, string $user): array => DB::transaction(function () use ($role, $user): array {
        DB::select("select set_config('app.tenant_id', ?, true), set_config('app.user_id', ?, true), set_config('app.user_role', ?, true)", [$this->school->tenant, $user, $role]);

        return DB::table('skills')->pluck('id')->all();
    });
    expect($seen('STUDENT', $this->ana))->toBe([$open])->and($seen('TEACHER', $this->teacher))->toEqualCanonicalizing([$closed, $open]);
});
