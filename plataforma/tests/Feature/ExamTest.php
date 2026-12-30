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
    $this->beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Física', 'title' => 'Cinemática'])->json('topic_id');
    $this->make = fn (string $kind = 'single', array $over = []): string => $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind, $over))->assertCreated()->json('data.id');
    $this->settings = fn (array $questions, array $graded = []): array => [
        'questions' => array_map(fn (string $id): array => ['id' => $id, 'points' => 2], $questions), 'minutes' => 30, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', ...$graded,
    ];
    $this->add = function (array $questions, array $graded = [], array $rule = []): array {
        $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
        $data = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'QUIZ', 'title' => 'Parcial', 'rule' => $rule, 'graded' => ($this->settings)($questions, $graded)])->assertCreated()->json('data');
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana, $this->beto]]);

        return [$course['id'], $data['sections'][0]['items'][0]['id']];
    };
    $this->exam = function (array $questions, array $graded = [], array $rule = []): array {
        $at = ($this->add)($questions, $graded, $rule);
        $this->school->call('POST', "/courses/{$at[0]}/publish")->assertOk();

        return $at;
    };
    $this->cover = fn (array $at) => $this->school->call('GET', "/learn/courses/{$at[0]}/quizzes/{$at[1]}")->assertOk()->json('data');
    $this->try = fn (array $at, array $body = []) => $this->school->call('POST', "/learn/courses/{$at[0]}/quizzes/{$at[1]}/attempts", $body);
    $this->start = fn (array $at, array $body = []): array => ($this->try)($at, $body)->assertOk()->json('data');
    $this->see = fn (array $at, string $attempt): array => $this->school->call('GET', "/learn/courses/{$at[0]}/quizzes/{$at[1]}/attempts/$attempt")->assertOk()->json('data');
    $this->save = fn (string $attempt, string $question, ?array $response) => $this->school->call('PUT', "/quiz-attempts/$attempt/questions/$question", ['response' => $response]);
    $this->check = fn (string $attempt, string $question, array $response, ?string $key = null) => $this->school->call('POST', "/quiz-attempts/$attempt/questions/$question/check", ['key' => $key ?? (string) Str::uuid7(), 'response' => $response]);
    $this->finish = fn (string $attempt) => $this->school->call('POST', "/quiz-attempts/$attempt/finish");
    $this->pick = fn (array $question, bool $right = true, int $n = 0): array => ['selected' => collect($question['prompt']['options'])->filter(fn (array $o): bool => ($o['text'] === 'Lima') === $right)->values()[$n]['id']];
    $this->board = fn (array $at, string $more = '') => $this->school->call('GET', "/courses/{$at[0]}/exams/{$at[1]}$more");
});

it('las preguntas al azar salen del tema y del nivel que pidió, sin repetir la que va siempre, y quedan fijas', function (): void {
    $fixed = ($this->make)();
    foreach (range(1, 3) as $i) {
        ($this->make)('single', ['level' => 2]);
    }
    $at = ($this->exam)([$fixed], ['picks' => [['topic' => $this->topic, 'level' => null, 'count' => 1, 'points' => 1], ['topic' => $this->topic, 'level' => 2, 'count' => 2, 'points' => 3]]]);
    ($this->as)('ana');
    expect(($this->cover)($at)['questions'])->toBe(4);
    $attempt = ($this->start)($at);
    $versions = School::db()->table('submission_items')->where('submission_id', $attempt['id'])->pluck('question_version_id');
    expect($attempt['questions'])->toHaveCount(4)->and($versions->unique())->toHaveCount(4)->and(array_column($attempt['questions'], 'points'))->toEqual([2, 1, 3, 3])
        ->and(array_column(($this->see)($at, $attempt['id'])['questions'], 'id'))->toBe(array_column($attempt['questions'], 'id'));
    // El alumno no recibe de dónde salieron
    expect($this->school->call('GET', "/learn/courses/{$at[0]}")->getContent())->not->toContain('picks');
});

it('no aparece y dice por qué, si no alcanzan las preguntas, si cierra antes de abrir o si dura más de lo que está abierto', function (): void {
    $one = ($this->make)('single', ['level' => 2]);
    $picks = fn (int $n): array => ['picks' => [['topic' => $this->topic, 'level' => 2, 'count' => $n, 'points' => 1]]];
    $publish = fn (array $at) => $this->school->call('POST', "/courses/{$at[0]}/publish");
    expect($publish(($this->add)([], $picks(2)))->assertOk()->json('data.problem'))->toContain('pides 2 al azar y quedan 1');
    expect($publish(($this->add)([$one], $picks(1)))->assertOk()->json('data.problem'))->toContain('quedan 0');
    $publish(($this->add)([], $picks(1)))->assertOk();
    $rule = ['opens_at' => now()->addDay()->toIso8601String(), 'closes_at' => now()->addDay()->addMinutes(20)->toIso8601String()];
    expect($publish(($this->add)([$one], [], $rule))->assertOk()->json('data.problem'))->toContain('dura 30 minutos');
});

it('pide la clave, la limita a cinco fallos y la clave nunca se devuelve', function (): void {
    $at = ($this->exam)([($this->make)()], ['has_code' => true, 'code' => 'turno 7a']);
    $draft = $this->school->call('GET', "/courses/{$at[0]}")->getContent();
    expect($draft)->toContain('"has_code":true')->not->toContain('turno 7a')->not->toContain('$2y$');
    // Guardar otra vez sin escribirla la conserva; el cambio desde el tablero vale en ese momento
    $this->school->call('PUT', "/items/{$at[1]}", ['title' => 'Parcial', 'section_id' => $this->school->call('GET', "/courses/{$at[0]}")->json('data.sections.0.id'), 'type' => 'QUIZ', 'graded' => ($this->settings)([($this->make)()], ['has_code' => true])])->assertOk();
    ($this->as)('ana');
    expect(($this->cover)($at)['needs_code'])->toBeTrue();
    ($this->try)($at)->assertConflict()->assertJsonPath('code', 'WRONG_CODE');
    foreach (range(1, 4) as $i) {
        ($this->try)($at, ['code' => "mal$i"])->assertJsonPath('code', 'WRONG_CODE');
    }
    ($this->try)($at, ['code' => 'TURNO7A'])->assertConflict()->assertJsonPath('code', 'TOO_MANY_CODES');
    ($this->as)('beto');
    ($this->start)($at, ['code' => 'Turno 7A']);
    ($this->as)('docente');
    $this->school->call('PUT', "/courses/{$at[0]}/exams/{$at[1]}/code", ['code' => 'otra'])->assertOk();
    $this->travel(11)->minutes();
    ($this->as)('ana');
    ($this->try)($at, ['code' => 'turno7a'])->assertJsonPath('code', 'WRONG_CODE');
    ($this->start)($at, ['code' => 'otra']);
});

it('solo deja empezar desde la red permitida', function (): void {
    $question = ($this->make)();
    $inside = ($this->exam)([$question], ['networks' => ['127.0.0.9/8']]);
    $outside = ($this->exam)([$question], ['networks' => ['203.0.113.77/24', '']]);
    expect($this->school->call('GET', "/courses/{$outside[0]}")->json('data.sections.0.items.0.graded.networks'))->toBe(['203.0.113.0/24']);
    ($this->as)('ana');
    ($this->start)($inside);
    expect(($this->cover)($outside)['outside'])->toBeTrue();
    ($this->try)($outside)->assertConflict()->assertJsonPath('code', 'OUTSIDE_NETWORK');
});

it('si solo se avanza, el servidor entrega una página y no acepta volver', function (): void {
    $at = ($this->exam)([($this->make)(), ($this->make)(), ($this->make)()], ['sequential' => true, 'per_page' => 2]);
    ($this->as)('ana');
    $first = ($this->start)($at);
    expect($first['questions'])->toHaveCount(2)->and($first['page'])->toBe(1)->and($first['total'])->toBe(3);
    ($this->save)($first['id'], $first['questions'][0]['id'], ($this->pick)($first['questions'][0]))->assertOk();
    foreach ([1, 1] as $from) {
        $this->school->call('POST', "/quiz-attempts/{$first['id']}/advance", ['from' => $from])->assertNoContent();
    }
    $second = ($this->see)($at, $first['id']);
    expect($second['page'])->toBe(2)->and($second['questions'])->toHaveCount(1)->and($second['questions'][0]['position'])->toBe(3);
    ($this->save)($first['id'], $first['questions'][0]['id'], null)->assertConflict()->assertJsonPath('code', 'NAVIGATION_LOCKED');
    ($this->finish)($first['id'])->assertNoContent();
    expect(($this->see)($at, $first['id'])['percent'])->toBe(33.33);
});

it('pregunta por pregunta: dice al momento cómo le fue y ya no se cambia', function (): void {
    $at = ($this->exam)([($this->make)(), ($this->make)()], ['behaviour' => 'IMMEDIATE', 'wrong_penalty' => 50]);
    ($this->as)('ana');
    $attempt = ($this->start)($at);
    [$one, $two] = $attempt['questions'];
    $key = (string) Str::uuid7();
    $result = ($this->check)($attempt['id'], $one['id'], ($this->pick)($one), $key)->assertOk()->assertJsonPath('data.state', 'CORRECT')->json('data');
    // La misma petición repetida da lo mismo; otra ya no
    expect(($this->check)($attempt['id'], $one['id'], ($this->pick)($one), $key)->json('data'))->toEqual($result);
    ($this->check)($attempt['id'], $one['id'], ($this->pick)($one, false))->assertConflict();
    ($this->save)($attempt['id'], $one['id'], null)->assertConflict();
    ($this->check)($attempt['id'], $two['id'], ($this->pick)($two, false))->assertJsonPath('data.state', 'WRONG');
    $now = ($this->see)($at, $attempt['id']);
    expect($now['running'])->toBeTrue()->and(array_column(array_column($now['questions'], 'result'), 'state'))->toBe(['CORRECT', 'WRONG']);
    ($this->finish)($attempt['id']);
    // 2 puntos menos 1 de descuento, sobre 4
    expect(($this->see)($at, $attempt['id'])['percent'])->toEqual(25);
});

it('con reintentos da la pista, resta un tercio por fallo y no revela la correcta antes de tiempo', function (): void {
    $at = ($this->exam)([($this->make)(), ($this->make)()], ['behaviour' => 'INTERACTIVE']);
    ($this->as)('ana');
    $attempt = ($this->start)($at);
    [$one, $two] = $attempt['questions'];
    $retry = ($this->check)($attempt['id'], $one['id'], ($this->pick)($one, false))->assertJsonPath('data.state', 'RETRY');
    expect($retry->getContent())->not->toContain('solution')->not->toContain(EXPLANATION);
    ($this->check)($attempt['id'], $one['id'], ($this->pick)($one))->assertJsonPath('data.state', 'CORRECT');
    // En la otra falla una vez y la deja: vale lo que logró, cero
    ($this->check)($attempt['id'], $two['id'], ($this->pick)($two, false));
    ($this->save)($attempt['id'], $two['id'], null)->assertOk();
    ($this->finish)($attempt['id'])->assertNoContent();
    $done = ($this->see)($at, $attempt['id']);
    expect($done['percent'])->toBe(33.25)->and($done['questions'][1]['result'])->toMatchArray(['state' => 'WRONG'])->toHaveKey('solution');
});

it('un cuestionario de los de siempre no se comprueba por partes', function (): void {
    $at = ($this->exam)([($this->make)()]);
    ($this->as)('ana');
    $attempt = ($this->start)($at);
    ($this->check)($attempt['id'], $attempt['questions'][0]['id'], ($this->pick)($attempt['questions'][0]))->assertConflict()->assertJsonPath('code', 'AT_THE_END');
});

it('con minutos de gracia ya no responde, pero puede entregar; si no entrega, no cuenta', function (): void {
    $at = ($this->exam)([($this->make)()], ['expired' => 'GRACE', 'grace' => 5]);
    $late = function (string $who) use ($at): array {
        ($this->as)($who);
        $attempt = ($this->start)($at);
        ($this->save)($attempt['id'], $attempt['questions'][0]['id'], ($this->pick)($attempt['questions'][0]))->assertOk();

        return $attempt;
    };
    $ana = $late('ana');
    $beto = $late('beto');
    $this->travel(31)->minutes();
    ($this->as)('ana');
    expect(($this->see)($at, $ana['id']))->toMatchArray(['running' => true, 'grace' => true]);
    ($this->save)($ana['id'], $ana['questions'][0]['id'], null)->assertConflict()->assertJsonPath('code', 'ONLY_HAND_IN');
    ($this->finish)($ana['id'])->assertNoContent();
    expect(($this->see)($at, $ana['id'])['percent'])->toEqual(100);

    $this->travel(5)->minutes();
    app()->call([new CloseQuizzes, 'handle']);
    ($this->as)('beto');
    $done = ($this->see)($at, $beto['id']);
    expect($done)->toMatchArray(['running' => false, 'reason' => 'DISCARDED', 'percent' => null, 'answers_shown' => false, 'questions' => []]);
    ($this->as)('docente');
    expect(collect($this->school->call('GET', "/courses/{$at[0]}/grades")->assertOk()->json('data.students'))->firstWhere('id', $this->beto)['items'][$at[1]]['grade'] ?? null)->toBeNull();
});

it('una excepción da más tiempo, otro intento y otra fecha solo a esa persona, aunque ya haya empezado', function (): void {
    $at = ($this->exam)([($this->make)()], [], ['closes_at' => now()->addMinutes(40)->toIso8601String()]);
    ($this->as)('ana');
    $attempt = ($this->start)($at);
    ($this->as)('docente');
    $path = "/courses/{$at[0]}/exams/{$at[1]}/exceptions";
    $this->school->call('PUT', $path, ['student_ids' => [$this->ana], 'extra_percent' => 0, 'extra_attempts' => 0, 'closes_at' => now()->addMinutes(20)->toIso8601String()])->assertJsonValidationErrorFor('closes_at');
    $this->school->call('PUT', $path, ['student_ids' => [$this->ana], 'extra_percent' => 100, 'extra_attempts' => 1, 'closes_at' => now()->addHours(3)->toIso8601String(), 'reason' => 'Descanso médico'])->assertOk();
    ($this->as)('ana');
    expect(($this->see)($at, $attempt['id'])['seconds_left'])->toBeGreaterThan(3590)->toBeLessThanOrEqual(3600)
        ->and(($this->cover)($at))->toMatchArray(['minutes' => 60, 'attempts_max' => 2]);
    ($this->finish)($attempt['id']);
    $this->travel(50)->minutes();
    // Para ella sigue abierto; para los demás ya cerró
    ($this->start)($at);
    ($this->as)('beto');
    expect(($this->cover)($at)['closed'])->toBeTrue();
    ($this->try)($at)->assertConflict();
    expect($this->school->call('GET', "/learn/courses/{$at[0]}")->getContent())->not->toContain('Descanso');
    ($this->as)('docente');
    expect($this->school->call('GET', '/audit')->getContent())->not->toContain('Descanso');
});

it('las salidas se anotan y, si el examen lo avisó, a la tercera se entrega', function (): void {
    $question = ($this->make)();
    $strict = ($this->exam)([$question], ['max_exits' => 3]);
    $loose = ($this->exam)([$question]);
    ($this->as)('ana');
    expect(($this->cover)($strict)['rules']['max_exits'])->toBe(3);
    $a = ($this->start)($strict);
    $b = ($this->start)($loose);
    $leave = function (string $attempt, string $kind = 'LEFT', int $ago = 0) {
        $this->travel(5)->seconds();

        return $this->school->call('POST', "/quiz-attempts/$attempt/events", ['kind' => $kind, 'ago' => $ago])->assertOk()->json('data');
    };
    ($this->save)($a['id'], $a['questions'][0]['id'], ($this->pick)($a['questions'][0]));
    foreach (range(1, 4) as $n) {
        expect($leave($b['id']))->toBe(['exits' => $n, 'finished' => false]);
    }
    $leave($a['id']);
    $leave($a['id'], 'BACK');
    $leave($a['id'], 'OFFLINE', 3);
    expect($leave($a['id'])['exits'])->toBe(2)->and($leave($a['id']))->toBe(['exits' => 3, 'finished' => true]);
    expect(($this->see)($strict, $a['id']))->toMatchArray(['running' => false, 'reason' => 'EXITS', 'percent' => 100.0]);

    ($this->as)('docente');
    $row = collect(($this->board)($strict)->assertOk()->json('data.students'))->firstWhere('id', $this->ana);
    expect($row['last'])->toMatchArray(['status' => 'FINISHED', 'exits' => 3, 'cuts' => 1, 'answered' => 1, 'total' => 1]);
    expect(array_column(($this->board)($strict, "/attempts/{$a['id']}/events")->json('data'), 'kind'))->toBe(['LEFT', 'BACK', 'OFFLINE', 'LEFT', 'LEFT', 'SENT']);
    // Cerrar uno pide motivo, y queda anotado
    $this->school->call('POST', "/courses/{$loose[0]}/exams/{$loose[1]}/attempts/{$b['id']}/close", ['reason' => ''])->assertJsonValidationErrorFor('reason');
    $this->school->call('POST', "/courses/{$loose[0]}/exams/{$loose[1]}/attempts/{$b['id']}/close", ['reason' => 'Cambio de turno'])->assertOk();
    $this->school->call('POST', "/courses/{$loose[0]}/exams/{$loose[1]}/attempts/{$a['id']}/close", ['reason' => 'De otro examen'])->assertNotFound();
});

it('entre un intento y otro hay que esperar, y según la nota le dice algo', function (): void {
    $at = ($this->exam)([($this->make)()], ['attempts' => 2, 'delay' => 60, 'bands' => [['from' => 0, 'text' => 'Repasa el capítulo 2'], ['from' => 90, 'text' => '¡Excelente!']]]);
    ($this->as)('ana');
    ($this->finish)(($this->start)($at)['id']);
    $cover = ($this->cover)($at);
    expect($cover['message'])->toBe('Repasa el capítulo 2')->and($cover['next_at'])->not->toBeNull();
    ($this->try)($at)->assertConflict()->assertJsonPath('code', 'TOO_SOON');
    $this->travel(61)->minutes();
    ($this->start)($at);
});

it('el mensaje según la nota admite imagen y video, y sale al terminar y en la portada', function (): void {
    $video = "Mira esto antes de seguir:\n\n[[video:https://www.youtube.com/watch?v=aqz-KE-bpKQ]]";
    $at = ($this->exam)([($this->make)()], ['bands' => [['from' => 0, 'text' => "  $video  "], ['from' => 50, 'text' => 'Vas bien'], ['from' => 90, 'text' => '¡Excelente!']]]);
    ($this->as)('ana');
    $id = ($this->start)($at)['id'];
    expect(json_encode(($this->see)($at, $id)))->not->toContain('Excelente');
    ($this->finish)($id);
    expect(($this->see)($at, $id)['message'])->toBe($video)->and(($this->cover)($at)['message'])->toBe($video);
});

it('el mensaje según la nota se revisa igual que una explicación', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $question = ($this->make)();
    foreach (['\\(\\href{x}{y}\\)', str_repeat('a', 4001), ' '] as $text) {
        $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'QUIZ', 'title' => 'Parcial', 'graded' => ($this->settings)([$question], ['bands' => [['from' => 0, 'text' => 'Hola'], ['from' => 90, 'text' => $text]]])])
            ->assertJsonValidationErrorFor('graded.bands.1.text');
    }
});

it('el análisis dice cuánto se acierta, si distingue y la opción más elegida, recién con diez respuestas', function (): void {
    $at = ($this->exam)([($this->make)(), ($this->make)()]);
    ($this->as)('ana');
    $attempt = ($this->start)($at);
    ($this->save)($attempt['id'], $attempt['questions'][0]['id'], ($this->pick)($attempt['questions'][0]));
    ($this->finish)($attempt['id']);
    ($this->as)('docente');
    expect(($this->board)($at, '/analysis')->assertOk()->json('data'))->toMatchArray(['enough' => 10])->and(($this->board)($at, '/analysis')->json('data.questions.0'))->toMatchArray(['answers' => 1, 'right' => null, 'tells' => null]);

    // Diez más, copiando el intento: seis bien y cuatro mal en la primera
    $db = School::db();
    $base = (array) $db->table('submissions')->where('id', $attempt['id'])->first();
    $items = $db->table('submission_items')->where('submission_id', $attempt['id'])->orderBy('position')->get();
    $answer = (array) $db->table('submission_answers')->where('submission_item_id', $items[0]->id)->first();
    $wrong = json_encode(($this->pick)($attempt['questions'][0], false));
    foreach (range(1, 10) as $i) {
        $student = $this->school->person(email: "alumno$i@ejemplo.test");
        $id = (string) Str::uuid7();
        $db->table('submissions')->insert([...$base, 'id' => $id, 'user_id' => $student, 'grade_percent' => $i <= 6 ? 50 : 0]);
        foreach ($items as $n => $item) {
            $itemId = (string) Str::uuid7();
            $db->table('submission_items')->insert([...(array) $item, 'id' => $itemId, 'submission_id' => $id, 'user_id' => $student, 'score_fraction' => $n === 0 && $i <= 6 ? 1 : 0]);
            $n === 0 && $db->table('submission_answers')->insert([...$answer, 'id' => (string) Str::uuid7(), 'submission_item_id' => $itemId, 'user_id' => $student, 'idempotency_key' => (string) Str::uuid7(), ...($i <= 6 ? [] : ['response_json' => $wrong])]);
        }
    }
    $questions = ($this->board)($at, '/analysis')->json('data.questions');
    expect($questions[0])->toMatchArray(['answers' => 11, 'right' => 64, 'tells' => 100, 'chosen' => ['text' => 'Lima', 'percent' => 64]])
        ->and($questions[1])->toMatchArray(['right' => 0, 'tells' => 0, 'chosen' => null]);
});

it('al duplicar un examen van sus reglas y su clave, no sus excepciones', function (): void {
    $at = ($this->exam)([($this->make)()], ['has_code' => true, 'code' => 'clave1', 'max_exits' => 2, 'sequential' => true, 'networks' => ['127.0.0.0/8']], ['closes_at' => now()->addDay()->toIso8601String()]);
    $this->school->call('PUT', "/courses/{$at[0]}/exams/{$at[1]}/exceptions", ['student_ids' => [$this->ana], 'extra_percent' => 0, 'extra_attempts' => 2, 'closes_at' => null])->assertOk();
    $this->school->call('POST', "/items/{$at[1]}/copy")->assertSuccessful();
    $copy = $this->school->call('GET', "/courses/{$at[0]}")->json('data.sections.0.items.1');
    expect($copy['graded'])->toMatchArray(['has_code' => true, 'max_exits' => 2, 'sequential' => true, 'networks' => ['127.0.0.0/8']]);
    $this->school->call('POST', "/courses/{$at[0]}/publish")->assertOk();
    ($this->as)('ana');
    expect(($this->cover)([$at[0], $copy['id']])['attempts_max'])->toBe(1);
    ($this->start)([$at[0], $copy['id']], ['code' => 'clave1']);
});

it('un docente de otro curso y un alumno no ven el tablero', function (): void {
    $at = ($this->exam)([($this->make)()]);
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    ($this->as)('otro');
    ($this->board)($at)->assertForbidden();
    ($this->as)('ana');
    ($this->board)($at)->assertForbidden();
});
