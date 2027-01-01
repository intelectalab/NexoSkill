<?php

declare(strict_types=1);

use App\Modules\Questions\Application\CloseQuizzes;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    School::$audio = $this->school->file($this->teacher);
    School::$image = $this->school->picture($this->teacher);
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Física', 'title' => 'Cinemática'])->json('topic_id');
    $this->make = fn (): string => $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, 'single'))->assertCreated()->json('data.id');
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $this->add = fn (array $item) => $this->school->call('POST', "/courses/{$this->course['id']}/items", ['section_id' => $this->course['sections'][0]['id'], 'title' => 'Parcial', 'rule' => [], ...$item]);
    $this->quiz = function (int $questions, array $graded = []): string {
        $id = ($this->add)(['type' => 'QUIZ', 'graded' => ['questions' => array_map(fn (): array => ['id' => ($this->make)(), 'points' => 2], range(1, $questions)), 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', ...$graded]])
            ->assertCreated()->json('data.sections.0.items.0.id');
        $this->show = function (): void {
            $this->school->call('POST', "/courses/{$this->course['id']}/participants", ['student_ids' => [$this->ana]]);
            $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();
        };
        ($this->show)();

        return $id;
    };
    $this->graded = fn (): array => $this->school->call('GET', "/courses/{$this->course['id']}")->json('data.sections.0.items.0.graded');
    $this->start = fn (string $quiz): array => $this->school->call('POST', "/learn/courses/{$this->course['id']}/quizzes/$quiz/attempts")->assertOk()->json('data');
    $this->see = fn (string $quiz, string $attempt): array => $this->school->call('GET', "/learn/courses/{$this->course['id']}/quizzes/$quiz/attempts/$attempt")->assertOk()->json('data');
    $this->save = fn (string $attempt, array $question) => $this->school->call('PUT', "/quiz-attempts/$attempt/questions/{$question['id']}", ['response' => ['selected' => collect($question['prompt']['options'])->firstWhere('text', 'Lima')['id']]]);
    $this->finish = fn (string $attempt) => $this->school->call('POST', "/quiz-attempts/$attempt/finish")->assertNoContent();
});

$byOne = ['sequential' => true, 'per_page' => 1, 'question_seconds' => 30];

it('sin elegir nada va con la automática y el estilo sobrio, y lo elegido llega al alumno', function (): void {
    $plain = ($this->quiz)(1);
    expect(($this->graded)())->toMatchArray(['layout' => 'AUTO', 'style' => 'PLAIN', 'question_seconds' => null]);
    ($this->as)('ana');
    expect(($this->start)($plain)['rules'])->toMatchArray(['layout' => 'AUTO', 'style' => 'PLAIN', 'question_seconds' => null]);
});

it('la nota es la misma en las cuatro maquetas y en los siete estilos', function (string $layout, string $style): void {
    $quiz = ($this->quiz)(2, ['layout' => $layout, 'style' => $style]);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    expect($attempt['rules']['layout'])->toBe($layout)->and($attempt['rules']['style'])->toBe($style)->and($attempt['question_left'])->toBeNull();
    ($this->save)($attempt['id'], $attempt['questions'][0])->assertOk();
    ($this->finish)($attempt['id']);
    expect(($this->see)($quiz, $attempt['id'])['percent'])->toEqual(50);
})->with([['AUTO', 'PLAIN'], ['TILES', 'VIVID'], ['GRID', 'INTENSE'], ['LIST', 'PLAIN'], ['AUTO', 'NEON'], ['TILES', 'PASTEL'], ['GRID', 'GRADIENT'], ['LIST', 'CONTRAST']]);

it('no guarda una maqueta, un estilo ni un tiempo que no existen', function (array $graded, string $field): void {
    ($this->add)(['type' => 'QUIZ', 'graded' => ['questions' => [['id' => ($this->make)(), 'points' => 2]], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', ...$graded]])
        ->assertJsonValidationErrorFor("graded.$field");
})->with([[['layout' => 'GRILLA'], 'layout'], [['style' => 'ARCOIRIS'], 'style'], [['style' => '01a00000-0000-7000-8000-000000000000'], 'style'], [['question_seconds' => 2], 'question_seconds']]);

it('el tiempo por pregunta solo se guarda si va de una en una y sin volver', function (): void {
    ($this->quiz)(1, ['question_seconds' => 30, 'per_page' => 1, 'sequential' => false]);
    expect(($this->graded)()['question_seconds'])->toBeNull();
});

it('recargar no da más tiempo: lo cuenta el servidor, y al acabarse sigue en la próxima con su tiempo entero', function () use ($byOne): void {
    $this->freezeTime();
    $quiz = ($this->quiz)(3, $byOne);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    expect($attempt['question_left'])->toBe(30);
    $this->travel(20)->seconds();
    expect(($this->see)($quiz, $attempt['id']))->toMatchArray(['page' => 1, 'question_left' => 10]);
    ($this->save)($attempt['id'], $attempt['questions'][0])->assertOk();

    $this->travel(20)->seconds();
    ($this->save)($attempt['id'], $attempt['questions'][0])->assertConflict()->assertJsonPath('code', 'QUESTION_TIME');
    $second = ($this->see)($quiz, $attempt['id']);
    expect($second)->toMatchArray(['page' => 2, 'question_left' => 30]);
    // Pasar por su cuenta también le da a la siguiente su tiempo entero
    $this->travel(12)->seconds();
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/advance", ['from' => 2])->assertNoContent();
    expect(($this->see)($quiz, $attempt['id']))->toMatchArray(['page' => 3, 'question_left' => 30]);
});

it('en la última, con el tiempo acabado, igual puede entregar, y vale lo que guardó', function () use ($byOne): void {
    $this->freezeTime();
    $quiz = ($this->quiz)(2, $byOne);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    ($this->save)($attempt['id'], $attempt['questions'][0])->assertOk();
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/advance", ['from' => 1])->assertNoContent();
    $this->travel(2)->hours();
    expect(($this->see)($quiz, $attempt['id']))->toMatchArray(['running' => true, 'page' => 2, 'question_left' => 0]);
    ($this->finish)($attempt['id']);
    expect(($this->see)($quiz, $attempt['id']))->toMatchArray(['running' => false, 'reason' => 'SUBMITTED'])->and(($this->see)($quiz, $attempt['id'])['percent'])->toEqual(50);
});

it('quien se va a la mitad y no vuelve en un día lo tiene entregado, con lo que guardó', function () use ($byOne): void {
    $this->freezeTime();
    $quiz = ($this->quiz)(2, $byOne);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    ($this->save)($attempt['id'], $attempt['questions'][0])->assertOk();
    $close = fn () => app()->call([new CloseQuizzes, 'handle']);
    $status = fn () => School::db()->table('submissions')->where('tenant_id', $this->school->tenant)->where('id', $attempt['id'])->value('status');
    $this->travel(2)->hours();
    $close();
    expect($status())->toBe('IN_PROGRESS');
    // La base mira su propio reloj
    School::db()->table('submissions')->where('tenant_id', $this->school->tenant)->where('id', $attempt['id'])->update(['page_started_at' => now()->subDays(3)]);
    $close();
    expect(($this->see)($quiz, $attempt['id']))->toMatchArray(['running' => false, 'reason' => 'TIME'])->and(($this->see)($quiz, $attempt['id'])['percent'])->toEqual(50);
});

it('la que ya se corrigió no lo saca mientras lee cómo le fue', function () use ($byOne): void {
    $this->freezeTime();
    $quiz = ($this->quiz)(2, [...$byOne, 'behaviour' => 'IMMEDIATE']);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    $question = $attempt['questions'][0];
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/questions/{$question['id']}/check", ['key' => (string) Str::uuid7(), 'response' => ['selected' => $question['prompt']['options'][0]['id']]])->assertOk();
    $this->travel(5)->minutes();
    expect(($this->see)($quiz, $attempt['id']))->toMatchArray(['page' => 1, 'question_left' => null]);
});

it('quien tiene más tiempo lo tiene también en cada pregunta, aunque ya haya empezado', function () use ($byOne): void {
    $this->freezeTime();
    $quiz = ($this->quiz)(2, $byOne);
    $extra = fn (int $percent) => $this->school->call('PUT', "/courses/{$this->course['id']}/exams/$quiz/exceptions", ['student_ids' => [$this->ana], 'extra_percent' => $percent, 'extra_attempts' => 0, 'closes_at' => null])->assertOk();
    $extra(50);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    expect($attempt['question_left'])->toBe(45);
    ($this->as)('docente');
    $extra(100);
    ($this->as)('ana');
    expect(($this->see)($quiz, $attempt['id'])['question_left'])->toBe(60);
});

it('una actividad interactiva también lleva su maqueta y su estilo, y se copian con ella', function (): void {
    $item = ($this->add)(['type' => 'ACTIVITY', 'question_ids' => [($this->make)()], 'layout' => 'TILES', 'style' => 'INTENSE'])->assertCreated()->json('data.sections.0.items.0');
    expect($item)->toMatchArray(['layout' => 'TILES', 'style' => 'INTENSE']);
    $this->school->call('POST', "/courses/{$this->course['id']}/participants", ['student_ids' => [$this->ana]]);
    $this->school->call('POST', "/courses/{$this->course['id']}/publish")->assertOk();
    $copy = $this->school->call('POST', "/courses/{$this->course['id']}/copy", ['title' => 'Otro'])->assertSuccessful()->json('data.id');
    expect($this->school->call('GET', "/courses/$copy")->json('data.sections.0.items.0'))->toMatchArray(['layout' => 'TILES', 'style' => 'INTENSE']);
    ($this->as)('ana');
    expect($this->school->call('GET', "/learn/courses/{$this->course['id']}/items/{$item['id']}")->assertOk()->json('data.content.activity'))->toMatchArray(['layout' => 'TILES', 'style' => 'INTENSE']);
});

it('para comparar solo salen los aspectos que usa algún curso', function (): void {
    expect($this->school->call('GET', '/course-looks')->assertOk()->json('data'))->toBe([]);
    School::db()->table('courses')->where('tenant_id', $this->school->tenant)->where('id', $this->course['id'])->update(['level' => 'CENTER']);
    expect($this->school->call('GET', '/course-looks')->json('data'))->toBe(['CENTER']);
    School::db()->table('courses')->where('tenant_id', $this->school->tenant)->where('id', $this->course['id'])->update(['status' => 'ARCHIVED']);
    expect($this->school->call('GET', '/course-looks')->json('data'))->toBe([]);
});

it('dice lo que llevan las opciones, para avisar si no caben, sin decir cuál es la correcta', function (): void {
    $one = ($this->make)();
    $found = $this->school->call('POST', "/courses/{$this->course['id']}/question-options", ['question_ids' => [$one]])->assertOk()->json('data');
    expect($found)->toHaveCount(1)->and($found[0]['kind'])->toBe('single')->and(array_column($found[0]['options'], 'text'))->toContain('Lima')
        ->and(array_keys($found[0]['options'][0]))->toBe(['text']);
    $this->school->person('STUDENT', 'beto@ejemplo.test');
    ($this->as)('beto');
    $this->school->call('POST', "/courses/{$this->course['id']}/question-options", ['question_ids' => [$one]])->assertForbidden();
});
