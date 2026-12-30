<?php

declare(strict_types=1);

use App\Modules\Courses\Application\Contracts\SeatHolds;
use App\Modules\Questions\Application\CloseQuizzes;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\Process\Process;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    School::$audio = $this->school->file($this->teacher);
    School::$image = $this->school->picture($this->teacher);
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Geografía', 'title' => 'Capitales'])->json('topic_id');
    $this->make = fn (string $kind, array $over = []): string => $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind, $over))->assertCreated()->json('data.id');

    /** Publica un curso con un cuestionario y matricula a Ana y a Beto. Deja [curso, elemento] */
    $this->quiz = function (array $questions, array $graded = [], array $rule = []): array {
        $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
        $data = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'QUIZ', 'title' => 'Práctica 1', 'rule' => $rule, 'graded' => [
            'questions' => array_map(fn (string $id): array => ['id' => $id, 'points' => 2], $questions), 'minutes' => 30, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', ...$graded,
        ]])->assertCreated()->json('data');
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana, $this->beto]]);
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return [$course['id'], $data['sections'][0]['items'][0]['id']];
    };
    $this->start = fn (array $quiz) => $this->school->call('POST', "/learn/courses/{$quiz[0]}/quizzes/{$quiz[1]}/attempts")->assertOk()->json('data');
    $this->see = fn (array $quiz, string $attempt) => $this->school->call('GET', "/learn/courses/{$quiz[0]}/quizzes/{$quiz[1]}/attempts/$attempt")->assertOk()->json('data');
    $this->save = fn (string $attempt, string $question, ?array $response) => $this->school->call('PUT', "/quiz-attempts/$attempt/questions/$question", ['response' => $response]);
    /** El id de la opción correcta tal como le tocó a este alumno */
    $this->right = fn (array $question): string => collect($question['prompt']['options'])->firstWhere('text', 'Lima')['id'];
});

it('se responde, se guarda sin corregir y se corrige al entregar', function (): void {
    $quiz = ($this->quiz)([($this->make)('single'), ($this->make)('numeric'), ($this->make)('tf')]);
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$quiz[0]}/quizzes/{$quiz[1]}")->assertJsonPath('data.attempts_left', 1)->assertJsonPath('data.questions', 3)->assertJsonMissingPath('data.question_ids');
    $attempt = ($this->start)($quiz);
    expect($attempt['running'])->toBeTrue()->and($attempt['seconds_left'])->toBeGreaterThan(1790)->toBeLessThanOrEqual(1800);

    // Nada de lo que recibe antes de entregar dice cuál es la correcta
    $raw = $this->school->call('GET', "/learn/courses/{$quiz[0]}/quizzes/{$quiz[1]}/attempts/{$attempt['id']}")->getContent();
    foreach ([EXPLANATION, HINT, 'answer_key', 'correct', 'solution', 'feedback', 'RESERVADO', '"result"'] as $secret) {
        expect($raw)->not->toContain($secret);
    }
    $saved = ($this->save)($attempt['id'], $attempt['questions'][0]['id'], ['selected' => ($this->right)($attempt['questions'][0])])->assertOk();
    expect($saved->json('data'))->toHaveKeys(['answered', 'problem', 'seconds_left'])->toHaveCount(3);
    ($this->save)($attempt['id'], $attempt['questions'][1]['id'], ['value' => '9'])->assertJsonPath('data.answered', true);

    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertNoContent();
    $done = ($this->see)($quiz, $attempt['id']);
    // 2 de 6 puntos: una bien, una mal y una en blanco
    expect($done['running'])->toBeFalse()->and($done['percent'])->toBe(33.33)->and($done['answers_shown'])->toBeTrue()
        ->and(array_column(array_column($done['questions'], 'result'), 'state'))->toBe(['CORRECT', 'WRONG', 'WRONG'])
        ->and($done['questions'][2]['result']['explanation'])->toBe(EXPLANATION);
    expect($this->school->call('GET', "/learn/courses/{$quiz[0]}")->json('data.progress'))->toBe(100);
    ($this->save)($attempt['id'], $attempt['questions'][1]['id'], ['value' => '3.5'])->assertConflict();
});

it('un curso en espera por una deuda no interrumpe el examen que ya empezó', function (): void {
    $quiz = ($this->quiz)([($this->make)('single')], ['attempts' => 2]);
    $path = "/learn/courses/{$quiz[0]}/quizzes/{$quiz[1]}";
    // Antes de la primera petición: cada ruta guarda su controlador
    $holds = new class implements SeatHolds
    {
        /** @var array<string, self::ALL> */
        public array $courses = [];

        public function of(string $studentId): array
        {
            return $this->courses;
        }

        public function sold(array $courseIds): array
        {
            return [];
        }
    };
    app()->instance(SeatHolds::class, $holds);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    $holds->courses = [$quiz[0] => SeatHolds::ALL];

    $this->school->call('GET', "/learn/courses/{$quiz[0]}/items/{$quiz[1]}")->assertOk();
    $this->school->call('GET', $path)->assertOk();
    ($this->save)($attempt['id'], $attempt['questions'][0]['id'], ['selected' => ($this->right)($attempt['questions'][0])])->assertOk();
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertNoContent();
    // Terminado, ya no empieza otro. Y a quien no lo había empezado no se le abre
    $this->school->call('POST', "$path/attempts")->assertStatus(423);
    ($this->as)('beto');
    $this->school->call('GET', $path)->assertStatus(423);
});

it('recargar retoma el mismo intento con lo que ya respondió y el tiempo que de verdad queda', function (): void {
    $quiz = ($this->quiz)([($this->make)('single'), ($this->make)('essay')], ['shuffle' => true]);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    $essay = collect($attempt['questions'])->firstWhere('kind', 'essay')['id'];
    ($this->save)($attempt['id'], $essay, ['text' => 'Dos palabras'])->assertJsonPath('data.answered', true)->assertJsonPath('data.problem', 'Escribe al menos 3 palabras. Llevas 2.');

    $this->travel(10)->minutes();
    $again = ($this->start)($quiz);
    expect($again['id'])->toBe($attempt['id'])->and(array_column($again['questions'], 'id'))->toBe(array_column($attempt['questions'], 'id'))
        ->and(array_column($again['questions'], 'prompt'))->toBe(array_column($attempt['questions'], 'prompt'))
        ->and(collect($again['questions'])->firstWhere('id', $essay)['response'])->toBe(['text' => 'Dos palabras'])
        ->and($again['seconds_left'])->toBeLessThanOrEqual(1200)->toBeGreaterThan(1190);
});

it('el tiempo lo controla el servidor: pasado el plazo no recibe nada y entrega lo guardado', function (): void {
    $quiz = ($this->quiz)([($this->make)('single'), ($this->make)('numeric')]);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    ($this->save)($attempt['id'], $attempt['questions'][0]['id'], ['selected' => ($this->right)($attempt['questions'][0])]);

    // Dentro de la tolerancia de red todavía llega
    $this->travel(30 * 60 + 3)->seconds();
    ($this->save)($attempt['id'], $attempt['questions'][1]['id'], ['value' => '1'])->assertOk()->assertJsonPath('data.seconds_left', 0);
    $this->travel(3)->seconds();
    // Mandar un reloj propio no cambia nada
    $this->school->call('PUT', "/quiz-attempts/{$attempt['id']}/questions/{$attempt['questions'][1]['id']}", ['response' => ['value' => '3.5'], 'seconds_left' => 900, 'expires_at' => '2099-01-01'])
        ->assertConflict()->assertJsonPath('code', 'QUIZ_FINISHED');

    $done = ($this->see)($quiz, $attempt['id']);
    expect($done['running'])->toBeFalse()->and($done['reason'])->toBe('TIME')->and($done['percent'])->toEqual(50);
});

it('la tarea programada entrega lo vencido aunque el alumno no vuelva, y no toca lo que sigue a tiempo', function (): void {
    $quiz = ($this->quiz)([($this->make)('single')]);
    ($this->as)('ana');
    $late = ($this->start)($quiz);
    ($this->save)($late['id'], $late['questions'][0]['id'], ['selected' => ($this->right)($late['questions'][0])]);
    ($this->as)('beto');
    $running = ($this->start)($quiz);
    // La consulta de lo vencido usa la hora de la base
    School::asSystem(fn ($db) => $db->table('submissions')->where('id', $late['id'])->update(['expires_at' => now()->subMinute()]));

    app(TenantContext::class)->clear();
    app()->call([new CloseQuizzes, 'handle']);

    $row = fn (string $id) => School::db()->table('submissions')->where('id', $id)->first(['status', 'end_reason', 'grade_percent']);
    expect((array) $row($late['id']))->toBe(['status' => 'FINISHED', 'end_reason' => 'TIME', 'grade_percent' => '100.00'])->and($row($running['id'])->status)->toBe('IN_PROGRESS')
        ->and(School::db()->table('enrollment_progress')->where('user_id', $this->ana)->count())->toBe(1);
});

it('veinte entregas a la vez dan un solo resultado', function (): void {
    $quiz = ($this->quiz)([($this->make)('single'), ($this->make)('essay')]);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    ($this->save)($attempt['id'], $attempt['questions'][0]['id'], ['selected' => ($this->right)($attempt['questions'][0])]);
    ($this->save)($attempt['id'], $attempt['questions'][1]['id'], ['text' => 'Uno dos tres cuatro']);

    // Veinte procesos de verdad, cada uno con su conexión, que esperan la misma señal para salir juntos
    $go = microtime(true) + 6;
    $code = '$app = require "bootstrap/app.php"; $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
        $c = app(App\Shared\Tenancy\TenantContext::class); $c->setTenant($argv[1]); $c->setActor($argv[2], "STUDENT"); Illuminate\Support\Facades\DB::select("select 1");
        $quiz = app(App\Modules\Questions\Application\RunQuiz::class); time_sleep_until(max((float) $argv[4], microtime(true) + 0.001)); $quiz->finish($argv[2], $argv[3]);';
    $runs = array_map(function () use ($code, $attempt, $go): Process {
        $run = new Process([PHP_BINARY, '-r', 'require "vendor/autoload.php"; '.$code, '--', $this->school->tenant, $this->ana, $attempt['id'], (string) $go], base_path(),
            ['APP_ENV' => 'testing', 'DB_DATABASE' => DB::connection('pgsql')->getDatabaseName()], timeout: 50);
        $run->start();

        return $run;
    }, range(1, 20));
    foreach ($runs as $run) {
        $run->wait();
        expect($run->getExitCode())->toBe(0, $run->getErrorOutput().$run->getOutput());
    }

    $items = array_column($attempt['questions'], 'id');
    expect(School::db()->table('submissions')->where('course_item_id', $quiz[1])->count())->toBe(1)
        ->and(School::db()->table('submission_answers')->whereIn('submission_item_id', $items)->count())->toBe(2)
        ->and(School::db()->table('manual_reviews')->whereIn('submission_item_id', $items)->count())->toBe(1)
        ->and(School::db()->table('submissions')->where('id', $attempt['id'])->value('status'))->toBe('IN_REVIEW');
});

it('respeta los intentos, y vale el que eligió el docente', function (string $policy, float $expected): void {
    $quiz = ($this->quiz)([($this->make)('single'), ($this->make)('numeric')], ['attempts' => 3, 'policy' => $policy]);
    ($this->as)('ana');
    // 50, 100 y 0
    foreach ([[true, false], [true, true], [false, false]] as [$first, $second]) {
        $attempt = ($this->start)($quiz);
        if ($first) {
            ($this->save)($attempt['id'], $attempt['questions'][0]['id'], ['selected' => ($this->right)($attempt['questions'][0])]);
        }
        if ($second) {
            ($this->save)($attempt['id'], $attempt['questions'][1]['id'], ['value' => '3.5']);
        }
        // Las respuestas correctas llegan solo cuando ya no le quedan intentos
        $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertNoContent();
        $done = ($this->see)($quiz, $attempt['id']);
        expect($done['answers_shown'])->toBe($attempt['number'] === 3)->and($done['questions'] === [])->toBe($attempt['number'] !== 3);
    }
    $this->school->call('POST', "/learn/courses/{$quiz[0]}/quizzes/{$quiz[1]}/attempts")->assertConflict()->assertJsonPath('code', 'NO_ATTEMPTS');
    $this->school->call('GET', "/learn/courses/{$quiz[0]}/quizzes/{$quiz[1]}")->assertJsonPath('data.attempts_left', 0);
    expect($this->school->call('GET', "/learn/courses/{$quiz[0]}/grades")->json('data.items.0.percent'))->toEqual($expected);
})->with([['BEST', 100.0], ['AVERAGE', 50.0], ['LAST', 0.0], ['FIRST', 50.0]]);

it('con otro intento abierto no se ven las respuestas, ni en los segundos en que todavía se puede guardar', function (): void {
    $quiz = ($this->quiz)([($this->make)('single')], ['attempts' => 2, 'answers' => 'CLOSE', 'minutes' => null], ['closes_at' => now()->addHour()->toIso8601String()]);
    ($this->as)('ana');
    $first = ($this->start)($quiz);
    $this->school->call('POST', "/quiz-attempts/{$first['id']}/finish")->assertNoContent();
    ($this->start)($quiz);
    $this->travel(1)->hours();
    $this->travel(2)->seconds();
    expect(($this->see)($quiz, $first['id'])['answers_shown'])->toBeFalse();
    $this->travel(5)->seconds();
    expect(($this->see)($quiz, $first['id'])['answers_shown'])->toBeTrue();
});

it('una grabación inventada en otra pregunta no deja el cuestionario sin nota ni da enlaces', function (): void {
    $quiz = ($this->quiz)([($this->make)('single'), ($this->make)('single', ['stem' => '¿Otra?'])]);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    foreach ($attempt['questions'] as $q) {
        ($this->save)($attempt['id'], $q['id'], ['selected' => 'x', 'recording' => School::$audio])->assertOk();
    }
    expect(json_encode(($this->see)($quiz, $attempt['id'])['questions'], JSON_THROW_ON_ERROR))->not->toContain(School::$audio);
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertNoContent();
    expect(School::db()->table('submissions')->where('id', $attempt['id'])->value('status'))->toBe('FINISHED');
});

it('no muestra las respuestas antes de tiempo', function (string $answers, bool $before, bool $after): void {
    $quiz = ($this->quiz)([($this->make)('single')], ['answers' => $answers], ['closes_at' => now()->addHours(2)->toIso8601String()]);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish");
    $sees = fn (): bool => str_contains((string) $this->school->call('GET', "/learn/courses/{$quiz[0]}/quizzes/{$quiz[1]}/attempts/{$attempt['id']}")->getContent(), EXPLANATION);
    expect($sees())->toBe($before);
    $this->travel(110)->minutes();
    ($this->as)('ana');
    $this->travel(20)->minutes();
    expect($sees())->toBe($after);
})->with([['END', true, true], ['CLOSE', false, true], ['NEVER', false, false]]);

it('el cierre del cuestionario acorta el tiempo, y después no se empieza', function (): void {
    $quiz = ($this->quiz)([($this->make)('single')], [], ['closes_at' => now()->addMinutes(10)->toIso8601String()]);
    ($this->as)('ana');
    expect(($this->start)($quiz)['seconds_left'])->toBeLessThanOrEqual(600);
    ($this->as)('beto');
    $this->travel(11)->minutes();
    $this->school->call('POST', "/learn/courses/{$quiz[0]}/quizzes/{$quiz[1]}/attempts")->assertConflict()->assertJsonPath('code', 'QUIZ_CLOSED');
});

it('quien ya empezó sigue y entrega aunque el docente oculte el cuestionario o lo cambie', function (): void {
    $quiz = ($this->quiz)([($this->make)('single')]);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    ($this->as)('docente');
    $item = $this->school->call('GET', "/courses/{$quiz[0]}")->json('data.sections.0.items.0');
    $this->school->call('PUT', "/items/{$quiz[1]}", [...$item, 'graded' => [...$item['graded'], 'questions' => [['id' => ($this->make)('tf'), 'points' => 1]]], 'rule' => ['visible' => false]])->assertOk();
    $this->school->call('POST', "/courses/{$quiz[0]}/publish")->assertOk();

    ($this->as)('ana');
    expect(array_column(($this->see)($quiz, $attempt['id'])['questions'], 'kind'))->toBe(['single']);
    ($this->save)($attempt['id'], $attempt['questions'][0]['id'], ['selected' => ($this->right)($attempt['questions'][0])])->assertOk();
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertNoContent();
    expect(($this->see)($quiz, $attempt['id'])['percent'])->toEqual(100);
    $this->school->call('POST', "/learn/courses/{$quiz[0]}/quizzes/{$quiz[1]}/attempts")->assertNotFound();
});

it('si la matemática no responde al entregar, espera: no pone cero', function (): void {
    $quiz = ($this->quiz)([($this->make)('single'), ($this->make)('symbolic')]);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    ($this->save)($attempt['id'], $attempt['questions'][1]['id'], ['text' => 'x^2 + 3x'])->assertOk();
    Http::fake(fn () => throw new ConnectionException('apagado'));
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertNoContent();
    expect(($this->see)($quiz, $attempt['id'])['percent'])->toBeNull();
    $this->school->call('GET', "/learn/courses/{$quiz[0]}/grades")->assertJsonPath('data.items.0.state', 'REVIEW');

    // Vuelve a responder
    Http::swap(new Factory);
    Cache::flush();
    app(TenantContext::class)->clear();
    app()->call([new CloseQuizzes, 'handle']);
    ($this->as)('ana');
    expect(($this->see)($quiz, $attempt['id'])['percent'])->toEqual(50);
});

it('nadie entra al intento de otro, ni desde otra institución', function (): void {
    $quiz = ($this->quiz)([($this->make)('single')]);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    $try = function () use ($quiz, $attempt): void {
        $this->school->call('GET', "/learn/courses/{$quiz[0]}/quizzes/{$quiz[1]}/attempts/{$attempt['id']}")->assertNotFound();
        ($this->save)($attempt['id'], $attempt['questions'][0]['id'], ['selected' => 'x'])->assertNotFound();
        $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertNotFound();
    };
    ($this->as)('beto');
    $try();
    ($this->as)('docente');
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertForbidden();
    $this->school->call('DELETE', '/session');
    $this->school = new School($this);
    $this->school->person(email: 'otra@ejemplo.test');
    ($this->as)('otra');
    $try();
});

it('rechaza un cuestionario mal armado', function (array $graded, string $field): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $question = ($this->make)('single');
    $graded = array_map(fn ($v) => $v === 'GAME' ? [['id' => ($this->make)('memory_pairs'), 'points' => 1]] : $v, $graded);
    $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'QUIZ', 'title' => 'X', 'graded' => [
        'questions' => [['id' => $question, 'points' => 1]], 'attempts' => 1, 'policy' => 'BEST', 'answers' => 'END', ...$graded]])->assertJsonValidationErrorFor("graded.$field");
})->with([
    'sin preguntas' => [['questions' => []], 'questions'],
    'un juego' => [['questions' => 'GAME'], 'questions'],
    'cero minutos' => [['minutes' => 0], 'minutes'],
    'intentos sin fin' => [['attempts' => 99], 'attempts'],
    'peso negativo' => [['weight' => -1], 'weight'],
]);

it('un cuestionario con entregas no se quita del curso; sin entregas sí, y sigue vivo hasta publicar', function (): void {
    School::changesWait();
    $quiz = ($this->quiz)([($this->make)('single')]);
    $this->school->call('DELETE', "/items/{$quiz[1]}")->assertOk()->assertJsonPath('data.sections.0.items', []);
    ($this->as)('ana');
    ($this->start)($quiz);

    ($this->as)('docente');
    $other = ($this->quiz)([($this->make)('single')]);
    ($this->as)('ana');
    ($this->start)($other);
    ($this->as)('docente');
    $this->school->call('DELETE', "/items/{$other[1]}")->assertJsonValidationErrorFor('item');
    $section = $this->school->call('GET', "/courses/{$other[0]}")->json('data.sections.0.id');
    $this->school->call('DELETE', "/sections/$section")->assertJsonValidationErrorFor('item');
});

it('una grabación hecha en el cuestionario la oye y la califica solo un docente del curso', function (): void {
    Storage::fake('files');
    $this->school->person('TEACHER', 'ajeno@ejemplo.test');
    $quiz = ($this->quiz)([($this->make)('speak')]);
    ($this->as)('ana');
    $attempt = ($this->start)($quiz);
    $question = $attempt['questions'][0]['id'];
    $voice = "\x1A\x45\xDF\xA3\x9F\x42\x86\x81\x01\x42\xF7\x81\x01\x42\xF2\x81\x04\x42\xF3\x81\x08\x42\x82\x84webm\x42\x87\x81\x04\x42\x85\x81\x02".str_repeat("\0", 64);
    $file = $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/questions/$question/recording", ['file' => UploadedFile::fake()->createWithContent('voz.webm', $voice)])->assertCreated()->json('data.id');
    ($this->save)($attempt['id'], $question, ['recording' => $file])->assertOk()->assertJsonPath('data.answered', true)->assertJsonPath('data.problem', null);
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertNoContent();
    expect(($this->see)($quiz, $attempt['id'])['percent'])->toBeNull();

    foreach (['beto', 'ajeno'] as $who) {
        ($this->as)($who);
        expect($this->school->call('GET', "/recordings/$file")->status())->toBeIn([403, 404])
            ->and($this->school->call('GET', "/answer-reviews/{$attempt['id']}")->status())->toBeIn([403, 404]);
    }

    ($this->as)('docente');
    $answer = $this->school->call('GET', "/answer-reviews/{$attempt['id']}")->assertOk()->assertJsonPath('data.answers.0.response.recording', $file)->json('data.answers.0');
    expect($this->school->call('GET', "/recordings/$file")->assertOk()->json('data.url'))->toBeString();
    $this->school->call('POST', "/answer-reviews/{$attempt['id']}", ['answers' => [['id' => $answer['id'], 'points' => $answer['max'], 'comment' => 'Muy clara', 'met' => []]]])->assertSuccessful();

    ($this->as)('ana');
    expect(($this->see)($quiz, $attempt['id'])['percent'])->toEqual(100);
});

it('con «al aprobarlo», quien no llega al mínimo no lo termina, y quien llega sí', function (): void {
    ($this->as)('docente');
    $quiz = ($this->quiz)([($this->make)('single')]);
    $draft = $this->school->call('GET', "/courses/{$quiz[0]}")->json('data.sections.0.items.0');
    $this->school->call('PUT', "/items/{$quiz[1]}", ['type' => 'QUIZ', 'section_id' => $draft['section_id'], 'title' => $draft['title'], 'graded' => $draft['graded'], 'rule' => [...$draft['rule'], 'completion' => 'PASS', 'min_percent' => 70]])->assertOk()->assertJsonPath('data.sections.0.items.0.rule.min_percent', 70);
    $done = fn (): bool => $this->school->call('GET', "/learn/courses/{$quiz[0]}")->json('data.sections.0.items.0.done');
    foreach (['ana' => false, 'beto' => true] as $who => $right) {
        ($this->as)($who);
        $attempt = ($this->start)($quiz);
        foreach ($attempt['questions'] as $q) {
            $option = collect($q['prompt']['options'])->first(fn (array $o): bool => ($o['text'] === 'Lima') === $right);
            $this->school->call('PUT', "/quiz-attempts/{$attempt['id']}/questions/{$q['id']}", ['response' => ['selected' => $option['id']]])->assertOk();
        }
        $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertSuccessful();
        expect($done())->toBe($right);
    }
});
