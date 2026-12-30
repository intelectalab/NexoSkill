<?php

declare(strict_types=1);

use App\Modules\LiveGames\Domain\Events\GameMoved;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    $this->people = [];
    foreach (['ana', 'beto', 'carla', 'fuera'] as $who) {
        $this->people[$who] = $this->school->person(email: "$who@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Geografía', 'title' => 'Capitales', 'before' => []])->assertCreated()->json('topic_id');
    $this->make = fn (string $kind = 'single', array $over = []): string => $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind, $over))->assertCreated()->json('data.id');
    /** Un curso a la vista, con Ana y Beto */
    $this->course = function (string $title = 'Historia', array $who = ['ana', 'beto']): string {
        $id = $this->school->call('POST', '/courses', ['title' => $title])->json('data.id');
        $this->school->call('POST', "/courses/$id/participants", ['student_ids' => array_map(fn (string $w): string => $this->people[$w], $who)]);
        $this->school->call('POST', "/courses/$id/publish")->assertOk();

        return $id;
    };
    $this->open = fn (string $course, array $over = []): TestResponse => $this->school->call('POST', "/courses/$course/live-games", ['topic' => $this->topic, 'count' => 5, 'seconds' => 20, ...$over]);
    $this->host = fn (string $game): array => $this->school->call('GET', "/live-games/$game/host")->assertOk()->json('data');
    $this->next = fn (string $game, int $from): array => $this->school->call('POST', "/live-games/$game/next", ['from' => $from])->assertOk()->json('data');
    $this->join = fn (string $game): array => $this->school->call('POST', "/live-games/$game/players")->assertOk()->json('data');
    $this->look = fn (string $game): array => $this->school->call('GET', "/live-games/$game")->assertOk()->json('data');
    $this->reply = fn (string $game, array $question, string $text): TestResponse => $this->school->call('POST', "/live-games/$game/answers", ['question' => $question['id'], 'response' => ['selected' => idOf($question['prompt']['options'], $text)]]);
    $this->travelTo(now()->startOfSecond());
});

it('una partida entera: sala, pregunta a la vez, puntos por rapidez, tabla y podio, sin tocar las notas', function (): void {
    ($this->make)();
    ($this->make)();
    $course = ($this->course)();
    $game = ($this->open)($course)->assertCreated()->json('data.id');
    $lobby = ($this->host)($game);
    expect($lobby)->toMatchArray(['phase' => 'LOBBY', 'position' => 0, 'total' => 2, 'players' => 0, 'names' => [], 'question' => null])->and($lobby['code'])->toMatch('/^\d{6}$/');

    // Ana entra con el código, como se lee en la pantalla; Beto, desde su curso
    ($this->as)('ana');
    $this->school->call('POST', '/live-games/code', ['code' => substr($lobby['code'], 0, 3).' '.substr($lobby['code'], 3)])->assertOk()->assertJsonPath('data', ['id' => $game, 'course_id' => $course]);
    expect(($this->join)($game))->toMatchArray(['phase' => 'LOBBY', 'question' => null, 'result' => null, 'top' => []]);
    ($this->as)('beto');
    expect(array_column($this->school->call('GET', '/live-games')->json('data'), 'id'))->toBe([$game]);
    ($this->join)($game);

    ($this->as)('docente');
    expect(($this->host)($game))->toMatchArray(['players' => 2])->and(($this->host)($game)['names'])->toEqualCanonicalizing(['Ana P.', 'Ana P.']);
    $open = ($this->next)($game, 0);
    expect($open)->toMatchArray(['phase' => 'QUESTION', 'position' => 1, 'solution' => null, 'counts' => null, 'answered' => 0])->and($open['opens'] - $open['now'])->toBe(3000)->and($open['closes'] - $open['opens'])->toBe(20000);
    // Tocar dos veces no salta la pregunta
    expect(($this->next)($game, 0)['position'])->toBe(1)->and(($this->next)($game, 1))->toMatchArray(['position' => 1, 'phase' => 'QUESTION']);

    ($this->as)('ana');
    $q = ($this->look)($game)['question'];
    // En la cuenta regresiva todavía no se responde
    ($this->reply)($game, $q, 'Lima')->assertConflict();
    $this->travel(3)->seconds();
    ($this->reply)($game, $q, 'Lima')->assertNoContent();
    ($this->as)('beto');
    $this->travel(10)->seconds();
    ($this->reply)($game, $q, 'Lima')->assertNoContent();

    // Respondieron todos: cierra sola, y cada quien ve lo suyo
    $seen = ($this->look)($game);
    expect($seen)->toMatchArray(['phase' => 'RESULT'])->and($seen['result'])->toMatchArray(['state' => 'CORRECT', 'won' => 750, 'explanation' => EXPLANATION])
        ->and($seen['me'])->toMatchArray(['points' => 750, 'place' => 2, 'answered' => true])
        ->and(array_map(fn (array $t): array => [$t['place'], $t['points'], $t['me']], $seen['top']))->toBe([[1, 1000, false], [2, 750, true]]);

    // El docente pasa a la segunda; solo responde Beto y se acaba el tiempo
    ($this->as)('docente');
    $result = ($this->host)($game);
    expect(array_values($result['counts']))->toBe([2])->and($result['solution']['solution']['selected'])->toBe(array_key_first($result['counts']));
    ($this->next)($game, 1);
    ($this->as)('beto');
    $q = ($this->look)($game)['question'];
    $this->travel(4)->seconds();
    ($this->reply)($game, $q, 'Lima')->assertNoContent();
    $this->travel(19)->seconds();
    ($this->as)('ana');
    expect(($this->look)($game))->toMatchArray(['phase' => 'RESULT'])->and(($this->look)($game)['result'])->toMatchArray(['won' => 0, 'state' => 'WRONG']);
    ($this->as)('docente');
    $end = ($this->next)($game, 2);
    expect($end)->toMatchArray(['phase' => 'FINISHED', 'live' => null])->and(array_column($end['top'], 'points'))->toBe([1725, 1000]);

    // Ni nota ni intento
    foreach (['submissions', 'gradebook_overrides'] as $table) {
        expect(School::db()->table($table)->where('tenant_id', $this->school->tenant)->count())->toBe(0);
    }
});

it('la respuesta no viaja antes del cierre: ni al alumno, ni al docente, ni por el canal', function (): void {
    foreach (['single', 'multi', 'tf'] as $kind) {
        ($this->make)($kind);
    }
    $course = ($this->course)();
    Event::fake([GameMoved::class]);
    $game = ($this->open)($course)->json('data.id');
    ($this->as)('ana');
    ($this->join)($game);
    ($this->as)('beto');
    ($this->join)($game);
    $hidden = ['"solution":{', '"correct"', '"fraction"', EXPLANATION, HINT, 'RESERVADO', '"won"'];
    for ($n = 0; $n < 3; $n++) {
        ($this->as)('docente');
        ($this->next)($game, $n);
        $this->school->call('GET', "/live-games/$game/host")->assertDontSee($hidden, false);
        $this->travel(4)->seconds();
        ($this->as)('ana');
        $shown = $this->school->call('GET', "/live-games/$game")->assertDontSee($hidden, false)->json('data');
        $prompt = $shown['question']['prompt'];
        $response = $shown['question']['kind'] === 'tf' ? ['values' => array_fill_keys(array_column($prompt['statements'], 'id'), true)]
            : ['selected' => $shown['question']['kind'] === 'multi' ? [$prompt['options'][0]['id']] : $prompt['options'][0]['id']];
        // Al responder tampoco se dice si acertó, ni cambian sus puntos
        $sent = $this->school->call('POST', "/live-games/$game/answers", ['question' => $shown['question']['id'], 'response' => $response])->assertNoContent();
        expect($sent->getContent())->toBe('');
        $after = $this->school->call('GET', "/live-games/$game")->assertDontSee($hidden, false)->json('data');
        expect($after['me']['points'])->toBe($shown['me']['points'])->and($after)->toMatchArray(['phase' => 'QUESTION', 'top' => [], 'result' => null])->and($after['me']['answered'])->toBeTrue();
        ($this->as)('docente');
        $this->school->call('POST', "/live-games/$game/close", ['from' => $n + 1])->assertOk()->assertJsonPath('data.phase', 'RESULT')->assertSee('"solution":{', false);
    }
    // Tres veces «siguiente» y tres «cerrar»: seis avisos, y cada uno solo dice un número
    Event::assertDispatchedTimes(GameMoved::class, 6);
    Event::assertDispatched(GameMoved::class, fn (GameMoved $e): bool => array_keys($e->broadcastWith()) === ['v'] && $e->broadcastOn()->name === "private-partida.{$this->school->tenant}.$game");
});

it('una respuesta por persona, solo la pregunta de ahora y nada después del cierre', function (): void {
    ($this->make)();
    ($this->make)();
    $course = ($this->course)();
    $game = ($this->open)($course)->json('data.id');
    ($this->as)('beto');
    ($this->join)($game);
    ($this->as)('ana');
    ($this->join)($game);
    ($this->as)('docente');
    ($this->next)($game, 0);
    $this->travel(5)->seconds();
    ($this->as)('ana');
    $first = ($this->look)($game)['question'];
    $this->school->call('POST', "/live-games/$game/answers", ['question' => $first['id'], 'response' => ['selected' => 'x']])->assertUnprocessable();
    ($this->reply)($game, $first, 'Cusco')->assertNoContent();
    ($this->reply)($game, $first, 'Lima')->assertConflict()->assertJsonPath('code', 'ALREADY_ANSWERED');
    // Quien recarga vuelve a su sitio: la misma pregunta, en el mismo orden, y ya respondida
    $back = ($this->join)($game);
    expect($back['question'])->toBe($first)->and($back['me']['answered'])->toBeTrue()->and($back['players'])->toBe(2);

    ($this->as)('beto');
    // Justo al cerrar ya es tarde
    $this->travel(18)->seconds();
    ($this->reply)($game, $first, 'Lima')->assertConflict()->assertJsonPath('code', 'QUESTION_CLOSED');
    ($this->as)('docente');
    ($this->next)($game, 1);
    $this->travel(5)->seconds();
    ($this->as)('beto');
    ($this->reply)($game, $first, 'Lima')->assertConflict();
    ($this->as)('docente');
    $this->school->call('POST', "/live-games/$game/finish")->assertJsonPath('data.phase', 'FINISHED');
    ($this->as)('beto');
    ($this->reply)($game, ['id' => $first['id'], 'prompt' => $first['prompt']], 'Lima')->assertConflict();
    expect(($this->look)($game))->toMatchArray(['phase' => 'FINISHED'])->and(School::db()->table('live_game_answers')->where('game_id', $game)->count())->toBe(1);
});

it('solo entra quien está en el curso, y solo la lleva quien lo edita', function (): void {
    ($this->make)();
    $course = ($this->course)();
    $game = ($this->open)($course)->json('data.id');
    $code = ($this->host)($game)['code'];
    config(['broadcasting.default' => 'null']);
    $this->school->call('GET', "/live-games/$game/channel?socket_id=1.2")->assertNotFound();
    config(['broadcasting.default' => 'reverb', 'broadcasting.connections.reverb.key' => 'k', 'broadcasting.connections.reverb.secret' => 's']);
    $channel = "private-partida.{$this->school->tenant}.$game";
    expect(($this->host)($game)['live'])->toBe(['key' => 'k', 'channel' => $channel]);
    $this->school->call('GET', "/live-games/$game/channel?socket_id=1.2")->assertJsonPath('data.auth', 'k:'.hash_hmac('sha256', "1.2:$channel", 's'));
    $this->school->call('GET', "/live-games/$game/channel?socket_id=1.2:private-otro")->assertUnprocessable();

    ($this->as)('fuera');
    $this->school->call('POST', '/live-games/code', ['code' => $code])->assertNotFound()->assertJsonPath('code', 'NO_GAME');
    $this->school->call('POST', '/live-games/code', ['code' => '12'])->assertUnprocessable();
    expect($this->school->call('GET', '/live-games')->json('data'))->toBe([]);
    foreach ([['GET', ''], ['POST', '/players'], ['GET', '/channel?socket_id=1.2']] as [$method, $path]) {
        $this->school->call($method, "/live-games/$game$path")->assertNotFound();
    }
    ($this->as)('ana');
    $this->school->call('GET', "/live-games/$game/channel?socket_id=1.2")->assertOk();
    foreach ([['GET', 'host'], ['POST', 'next'], ['POST', 'close'], ['POST', 'finish']] as [$method, $path]) {
        $this->school->call($method, "/live-games/$game/$path", ['from' => 0])->assertForbidden();
    }
    ($this->as)('otro');
    foreach ([['GET', 'host'], ['POST', 'next'], ['GET', 'channel?socket_id=1.2']] as [$method, $path]) {
        $this->school->call($method, "/live-games/$game/$path", ['from' => 0])->assertForbidden();
    }
    ($this->open)($course)->assertForbidden();

    // Otra institución: ni existe
    $other = new School($this);
    $other->person(email: 'eva@otra.test');
    $this->school->call('DELETE', '/session');
    $other->signIn('eva@otra.test')->assertOk();
    $other->call('POST', '/live-games/code', ['code' => $code])->assertNotFound();
    $other->call('GET', "/live-games/$game")->assertNotFound();
    $other->call('GET', "/live-games/$game/channel?socket_id=1.2")->assertNotFound();
});

it('dos partidas a la vez no se cruzan', function (): void {
    ($this->make)();
    [$one, $two] = [($this->course)('Uno', ['ana']), ($this->course)('Dos', ['beto'])];
    [$a, $b] = [($this->open)($one)->json('data.id'), ($this->open)($two)->json('data.id')];
    expect(($this->host)($a)['code'])->not->toBe(($this->host)($b)['code']);
    ($this->as)('ana');
    ($this->join)($a);
    $this->school->call('POST', "/live-games/$b/players")->assertNotFound();
    ($this->as)('beto');
    ($this->join)($b);
    ($this->as)('docente');
    ($this->next)($a, 0);
    ($this->next)($b, 0);
    $this->travel(4)->seconds();
    ($this->as)('ana');
    $q = ($this->look)($a)['question'];
    $this->school->call('POST', "/live-games/$b/answers", ['question' => $q['id'], 'response' => ['selected' => 'x']])->assertNotFound();
    ($this->reply)($a, $q, 'Lima')->assertNoContent();
    ($this->as)('docente');
    expect(($this->host)($a))->toMatchArray(['phase' => 'RESULT', 'answered' => 1])->and(($this->host)($b))->toMatchArray(['phase' => 'QUESTION', 'answered' => 0, 'players' => 1]);
});

it('si el docente se va, la partida termina sola y el código queda libre', function (): void {
    ($this->make)();
    $course = ($this->course)();
    $game = ($this->open)($course)->json('data.id');
    ($this->as)('ana');
    ($this->join)($game);
    $this->travel(9)->minutes();
    expect(($this->look)($game)['phase'])->toBe('LOBBY');
    // Con su pantalla abierta sigue contando desde entonces
    ($this->as)('docente');
    ($this->host)($game);
    $this->travel(9)->minutes();
    ($this->as)('ana');
    expect(($this->look)($game)['phase'])->toBe('LOBBY');
    $this->travel(2)->minutes();
    expect(($this->look)($game)['phase'])->toBe('FINISHED')->and($this->school->call('GET', '/live-games')->json('data'))->toBe([]);
    ($this->as)('docente');
    expect($this->school->call('GET', "/courses/$course/live-games")->json('data.open'))->toBe([]);
});

it('las preguntas salen de un cuestionario, en su orden, o de una categoría, sin las reservadas ni las que se escriben', function (): void {
    $ids = [($this->make)('single', ['stem' => 'Primera']), ($this->make)('numeric'), ($this->make)('tf', ['stem' => 'Segunda'])];
    ($this->make)('single', ['stem' => 'Suelta']);
    $course = ($this->course)();
    $section = $this->school->call('GET', "/courses/$course")->json('data.sections.0.id');
    $quiz = $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'QUIZ', 'title' => 'Repaso', 'graded' => [
        'questions' => array_map(fn (string $id): array => ['id' => $id, 'points' => 1], $ids), 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END']])->assertCreated()->json('data.sections.0.items.0.id');
    $this->school->call('POST', "/courses/$course/publish");
    $from = $this->school->call('GET', "/courses/$course/live-games")->assertOk()->json('data');
    expect($from['quizzes'])->toBe([['id' => $quiz, 'title' => 'Repaso', 'questions' => 2, 'all' => 3]])
        ->and(array_column($from['topics'], 'questions', 'path'))->toBe(['Geografía' => 1, 'Geografía › Capitales' => 1]);

    $game = ($this->open)($course, ['topic' => null, 'quiz' => $quiz])->assertCreated()->json('data.id');
    expect(($this->next)($game, 0))->toMatchArray(['total' => 2, 'title' => 'Repaso'])->and(($this->host)($game)['question']['prompt']['stem'])->toBe('Primera');
    $game = ($this->open)($course)->json('data.id');
    expect(($this->next)($game, 0)['question']['prompt']['stem'])->toBe('Suelta');
    expect($this->school->call('GET', "/courses/$course/live-games")->json('data.open'))->toHaveCount(2);

    ($this->open)($course, ['topic' => null])->assertUnprocessable();
    ($this->open)($course, ['seconds' => 7])->assertUnprocessable();
    ($this->open)($course, ['count' => 31])->assertUnprocessable();
    ($this->open)($course, ['topic' => (string) Str::uuid()])->assertNotFound();
});

it('en kinder no hay partidas, y en primaria a nadie se le dice su puesto', function (): void {
    ($this->make)();
    $course = ($this->course)('Aula', ['ana', 'beto', 'carla']);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'KINDER']);
    expect($this->school->call('GET', "/courses/$course/live-games")->json('data'))->toBe(['open' => [], 'quizzes' => [], 'topics' => []]);
    ($this->open)($course)->assertConflict()->assertJsonPath('code', 'NOT_FOR_KINDER');

    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'PRIMARY']);
    $game = ($this->open)($course)->assertCreated()->json('data.id');
    ($this->as)('ana');
    ($this->join)($game);
    ($this->as)('docente');
    ($this->next)($game, 0);
    $this->travel(4)->seconds();
    ($this->as)('ana');
    ($this->reply)($game, ($this->look)($game)['question'], 'Lima')->assertNoContent();
    expect(($this->look)($game))->toMatchArray(['level' => 'PRIMARY', 'phase' => 'RESULT'])->and(($this->look)($game)['me'])->toMatchArray(['place' => null, 'points' => 975]);
});

it('sin mostrar el curso no se abre, y si el canal falla la partida sigue', function (): void {
    ($this->make)();
    $id = $this->school->call('POST', '/courses', ['title' => 'Oculto'])->json('data.id');
    ($this->open)($id)->assertConflict()->assertJsonPath('code', 'NOT_SHOWN');
    $course = ($this->course)();
    $game = ($this->open)($course)->json('data.id');
    Event::listen(GameMoved::class, fn () => throw new RuntimeException('caído'));
    expect(($this->next)($game, 0)['phase'])->toBe('QUESTION');
});
