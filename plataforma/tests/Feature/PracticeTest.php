<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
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
    // Los del banco general quedan abiertos para practicar: cerrados están en OpenTopicsTest
    $this->addTopic = function (string $title, array $before = [], ?string $bank = null): string {
        $id = $this->school->call('POST', '/banks/'.($bank ?? $this->bank).'/topics', ['unit' => 'Geografía', 'title' => $title, 'before' => $before])->assertCreated()->json('topic_id');
        $bank === null && $this->school->call('PUT', "/topics/$id/practice", ['open' => true])->assertOk();

        return $id;
    };
    $this->topic = ($this->addTopic)('Capitales');
    $this->make = fn (array $over = [], string $kind = 'single', ?string $topic = null, ?string $bank = null): string => $this->school->call('POST', '/banks/'.($bank ?? $this->bank).'/questions', question($topic ?? $this->topic, $kind, $over))->assertCreated()->json('data.id');

    /** Un curso publicado con esa gente. Devuelve [curso, su banco] */
    $this->course = function (array $students, string $title = 'Curso'): array {
        $id = $this->school->call('POST', '/courses', ['title' => $title])->json('data.id');
        $this->school->call('POST', "/courses/$id/participants", ['student_ids' => $students]);
        $this->school->call('POST', "/courses/$id/publish")->assertOk();

        return [$id, $this->school->call('GET', "/courses/$id/bank")->json('data.id')];
    };
    $this->map = fn (): array => $this->school->call('GET', '/practice')->assertOk()->json('data');
    $this->begin = fn (int $level = 2, ?string $topic = null): TestResponse => $this->school->call('POST', '/practice/sessions', ['topic_id' => $topic ?? $this->topic, 'level' => $level]);
    $this->send = fn (string $practice, array $q, string $text, ?string $key = null): TestResponse => $this->school->call('POST', "/practice/sessions/$practice/questions/{$q['id']}", ['key' => $key ?? (string) Str::uuid(), 'response' => ['selected' => idOf($q['prompt']['options'], $text)]]);
    /** Falla las dos oportunidades */
    $this->fail = function (string $practice, array $q): TestResponse {
        ($this->send)($practice, $q, 'Cusco')->assertJsonPath('data.result.state', 'RETRY');

        return ($this->send)($practice, $q, 'Puno')->assertJsonPath('data.result.state', 'WRONG');
    };
});

it('al primer fallo llega la pista y no la respuesta; al segundo, la explicación', function (): void {
    ($this->make)();
    ($this->as)('ana');
    $started = ($this->begin)()->assertOk();
    foreach ([EXPLANATION, HINT, 'solution', 'correct', 'capital inca'] as $secret) {
        $started->assertDontSee($secret, false);
    }
    $p = $started->json('data');
    $first = ($this->send)($p['id'], $p['questions'][0], 'Cusco')->assertOk()->assertDontSee(EXPLANATION)->json('data');
    expect($first)->toMatchArray(['finished' => false, 'counted' => null, 'state' => null])
        ->and($first['result'])->toMatchArray(['state' => 'RETRY', 'hint' => HINT])->not->toHaveKeys(['solution', 'explanation']);
    // Recargar tampoco la muestra, ni volver a entrar al nivel: sigue la misma práctica
    $this->school->call('GET', "/practice/sessions/{$p['id']}")->assertJsonPath('data.questions.0.result.state', 'RETRY')->assertDontSee(EXPLANATION);
    ($this->begin)()->assertJsonPath('data.id', $p['id'])->assertDontSee(EXPLANATION);

    ($this->send)($p['id'], $p['questions'][0], 'Puno')->assertJsonPath('data.result.explanation', EXPLANATION)
        ->assertJsonPath('data.finished', true)->assertJsonPath('data.counted', 'WRONG')->assertJsonPath('data.state', 'REVIEW');
});

it('Mi ruta y Practicar salen de la misma consulta: cambia el nivel y cambia todo a la vez', function (): void {
    foreach ([1, 2, 2, 4] as $level) {
        ($this->make)(['level' => $level]);
    }
    ($this->as)('ana');
    $topic = ($this->map)()['topics'][0];
    expect($topic)->toMatchArray(['id' => $this->topic, 'state' => 'NONE', 'mastered' => 0, 'total' => 3, 'next' => 1, 'mine' => false])
        ->and(array_column($topic['levels'], 'state'))->toBe(['NONE', 'NONE', 'EMPTY', 'NONE', 'EMPTY']);

    $p = ($this->begin)(2)->assertJsonPath('data.harder', 4)->json('data');
    expect($p['questions'])->toHaveCount(2);
    ($this->send)($p['id'], $p['questions'][0], 'Lima')->assertJsonPath('data.counted', 'CLEAN')->assertJsonPath('data.state', 'STARTED');
    ($this->send)($p['id'], $p['questions'][1], 'Lima')->assertJsonPath('data.finished', true)->assertJsonPath('data.state', 'MASTERED');
    $map = ($this->map)();
    expect($map['topics'][0])->toMatchArray(['state' => 'STARTED', 'mastered' => 1, 'next' => 1])->and($map)->toMatchArray(['today' => 2, 'streak' => ['weeks' => 0, 'days' => 1], 'errors' => 0]);

    ($this->begin)(3)->assertConflict()->assertJsonPath('code', 'NOTHING_TO_PRACTICE');
});

it('un tema de sus cursos entra solo a la ruta; uno del banco general lo agrega y lo quita', function (): void {
    ($this->make)();
    [$course, $bank] = ($this->course)([$this->ana], 'Historia');
    $second = ($this->addTopic)('Incas', bank: $bank);
    $first = ($this->addTopic)('Culturas', bank: $bank);
    // «Incas» va primero en el banco, pero hace falta «Culturas»
    $this->school->call('PUT', "/topics/$second", ['unit' => 'Geografía', 'title' => 'Incas', 'before' => [$first]])->assertOk();
    ($this->make)(topic: $second, bank: $bank);
    ($this->make)(topic: $first, bank: $bank);

    ($this->as)('ana');
    $map = ($this->map)();
    expect(array_column($map['topics'], 'title'))->toBe(['Culturas', 'Incas', 'Capitales'])->and(array_column($map['topics'], 'mine'))->toBe([true, true, false])
        ->and($map['topics'][0]['course'])->toBe('Historia')->and($map['current'])->toBe($first);
    $added = $this->school->call('PUT', "/practice/topics/{$this->topic}")->assertOk()->json('data.topics.2');
    expect($added)->toMatchArray(['mine' => true, 'added' => true, 'course' => null]);
    $this->school->call('PUT', "/practice/topics/{$this->topic}")->assertOk();
    $this->school->call('DELETE', "/practice/topics/{$this->topic}")->assertJsonPath('data.topics.2.mine', false);

    // Beto no está en ese curso: ni ve sus temas ni puede practicarlos o agregarlos
    ($this->as)('beto');
    expect(array_column(($this->map)()['topics'], 'title'))->toBe(['Capitales']);
    ($this->begin)(2, $first)->assertConflict();
    $this->school->call('PUT', "/practice/topics/$first")->assertNotFound();
});

it('una pregunta del banco general que el docente trae a su curso trae su tema a la ruta', function (): void {
    $id = ($this->make)();
    [$course] = ($this->course)([$this->ana]);
    $this->school->call('POST', "/courses/$course/bank/questions", ['question_ids' => [$id]])->assertNoContent();
    ($this->as)('ana');
    expect(($this->map)()['topics'][0])->toMatchArray(['mine' => true, 'added' => false, 'course' => 'Curso']);
});

it('no se practica lo que sirve para evaluar, lo que no está publicado ni lo que no se corrige solo', function (): void {
    School::changesWait();
    ($this->make)(['exam_only' => true]);
    ($this->make)(['publish' => false]);
    foreach (['essay', 'memory_pairs'] as $kind) {
        ($this->make)([], $kind);
    }
    $quiz = ($this->make)();
    [$course] = ($this->course)([$this->ana]);
    $section = $this->school->call('GET', "/courses/$course")->json('data.sections.0.id');
    ($this->as)('ana');
    expect(($this->map)()['topics'])->toHaveCount(1);

    // En cuanto entra a un cuestionario, todavía en borrador, deja de verse
    ($this->as)('docente');
    $item = $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'QUIZ', 'title' => 'Examen', 'rule' => [], 'graded' => [
        'questions' => [['id' => $quiz, 'points' => 2]], 'minutes' => 30, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END']])->assertCreated()->json('data.sections.0.items.0.id');
    ($this->as)('ana');
    expect(($this->map)()['topics'])->toBe([]);
    ($this->begin)()->assertConflict();

    // Quitada del borrador, sigue en lo publicado: vuelve recién al publicar el cambio
    ($this->as)('docente');
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    $this->school->call('DELETE', "/items/$item")->assertSuccessful();
    foreach ([0, 1] as $shown) {
        ($this->as)('ana');
        expect(($this->map)()['topics'])->toHaveCount($shown);
        ($this->as)('docente');
        $this->school->call('POST', "/courses/$course/publish")->assertOk();
    }
});

it('la marca «solo para evaluar» se guarda y se conserva si el formulario no la envía', function (): void {
    $id = ($this->make)(['exam_only' => true]);
    $this->school->call('GET', "/questions/$id")->assertJsonPath('data.exam_only', true);
    $this->school->call('PUT', "/questions/$id", question($this->topic))->assertJsonPath('data.exam_only', true);
    $this->school->call('PUT', "/questions/$id", question($this->topic, over: ['exam_only' => false]))->assertJsonPath('data.exam_only', false);
});

it('cada tipo que se corrige solo se puede practicar sin mostrar su respuesta', function (string $kind): void {
    ($this->make)([], $kind);
    ($this->as)('ana');
    $response = ($this->begin)()->assertOk()->assertJsonPath('data.questions.0.kind', $kind);
    foreach ([EXPLANATION, HINT, 'RESERVADO', '"solution', '"feedback', '"correct', '"accepted', '"tolerance'] as $secret) {
        $response->assertDontSee($secret, false);
    }
})->with(KindCatalog::practicable());

it('lo que falla queda por repasar y sale con dos aciertos seguidos a la primera', function (): void {
    $id = ($this->make)();
    ($this->as)('ana');
    $p = ($this->begin)()->json('data');
    ($this->fail)($p['id'], $p['questions'][0]);
    expect($this->school->call('GET', '/practice/errors')->json('data.0'))->toMatchArray(['id' => $id, 'topic' => 'Capitales', 'level' => 2, 'times' => 1, 'streak' => 0]);
    // Verlo trae lo que respondió y la correcta
    $this->school->call('GET', "/practice/errors/$id")->assertJsonPath('data.result.state', 'WRONG')->assertJsonPath('data.result.explanation', EXPLANATION)
        ->assertJsonPath('data.response.selected', idOf($p['questions'][0]['prompt']['options'], 'Puno'));

    $drill = fn (): array => $this->school->call('POST', '/practice/errors/sessions')->assertOk()->json('data');
    $p = $drill();
    expect($drill()['id'])->toBe($p['id'])->and($p['topic'])->toBeNull();
    ($this->send)($p['id'], $p['questions'][0], 'Lima')->assertJsonPath('data.finished', true);
    // Con pista vuelve a empezar la cuenta
    $p = $drill();
    ($this->send)($p['id'], $p['questions'][0], 'Cusco');
    ($this->send)($p['id'], $p['questions'][0], 'Lima')->assertJsonPath('data.counted', 'HELPED');
    expect(($this->map)()['errors'])->toBe(1)->and($this->school->call('GET', '/practice/errors')->json('data.0.streak'))->toBe(0);
    foreach ([1, 0] as $left) {
        $p = $drill();
        ($this->send)($p['id'], $p['questions'][0], 'Lima')->assertJsonPath('data.counted', 'CLEAN');
        expect(($this->map)()['errors'])->toBe($left);
    }
    $this->school->call('POST', '/practice/errors/sessions')->assertConflict()->assertJsonPath('code', 'NOTHING_TO_PRACTICE');
    $this->school->call('GET', "/practice/errors/$id")->assertNotFound();
});

it('repetir la petición no cuenta dos veces', function (): void {
    ($this->make)();
    ($this->make)();
    ($this->as)('ana');
    $p = ($this->begin)()->json('data');
    $key = (string) Str::uuid();
    $one = ($this->send)($p['id'], $p['questions'][0], 'Lima', $key)->json('data');
    $two = ($this->send)($p['id'], $p['questions'][0], 'Lima', $key)->assertOk()->json('data');
    expect($two['result'])->toEqual($one['result'])->and($two['state'])->toBe('STARTED')->and(($this->map)()['today'])->toBe(1);
    ($this->send)($p['id'], $p['questions'][0], 'Cusco', $key)->assertConflict()->assertJsonPath('code', 'KEY_REUSED');
    ($this->send)($p['id'], $p['questions'][0], 'Lima')->assertConflict()->assertJsonPath('code', 'ALREADY_ANSWERED');
});

it('la siguiente práctica trae primero los errores y después lo que nunca vio', function (): void {
    $all = array_map(fn (): string => ($this->make)(), range(1, 9));
    ($this->as)('ana');
    $p = ($this->begin)()->json('data');
    expect($p['questions'])->toHaveCount(7);
    ($this->fail)($p['id'], $p['questions'][0]);
    foreach (array_slice($p['questions'], 1) as $q) {
        ($this->send)($p['id'], $q, 'Lima');
    }
    $of = fn (string $practice): array => School::db()->table('submission_items as i')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')->where('i.submission_id', $practice)->orderBy('i.position')->pluck('v.question_id')->all();
    $seen = $of($p['id']);
    $next = $of(($this->begin)()->json('data.id'));
    $new = array_diff($all, $seen);
    expect($next[0])->toBe($seen[0])->and(array_diff([$next[1], $next[2]], $new))->toBe([]);
});

it('nadie ve ni responde la práctica o los errores de otro', function (): void {
    $id = ($this->make)();
    ($this->as)('ana');
    $p = ($this->begin)()->json('data');
    ($this->fail)($p['id'], $p['questions'][0]);

    ($this->as)('beto');
    $this->school->call('GET', "/practice/sessions/{$p['id']}")->assertNotFound();
    ($this->send)($p['id'], $p['questions'][0], 'Lima')->assertNotFound();
    $this->school->call('GET', "/practice/errors/$id")->assertNotFound();
    expect(($this->map)())->toMatchArray(['errors' => 0, 'today' => 0])->and(($this->map)()['topics'][0]['state'])->toBe('NONE');

    ($this->as)('docente');
    $this->school->call('GET', '/practice')->assertForbidden();
    ($this->begin)()->assertForbidden();

    $other = new School($this);
    $other->person(email: 'carla@ejemplo.test');
    $other->signIn('carla@ejemplo.test')->assertOk();
    expect($other->call('GET', '/practice')->json('data.topics'))->toBe([]);
    $other->call('POST', '/practice/sessions', ['topic_id' => $this->topic, 'level' => 2])->assertConflict();
    $other->call('GET', "/practice/sessions/{$p['id']}")->assertNotFound();
});

it('una pregunta que se retira sale de los errores, y la práctica no cambia ninguna nota', function (): void {
    $id = ($this->make)();
    [$course] = ($this->course)([$this->ana]);
    ($this->as)('ana');
    $p = ($this->begin)()->json('data');
    ($this->fail)($p['id'], $p['questions'][0]);
    $this->school->call('GET', "/learn/courses/$course")->assertJsonPath('data.progress', 0);
    ($this->as)('docente');
    $this->school->call('DELETE', "/questions/$id")->assertNoContent();
    ($this->as)('ana');
    expect(($this->map)())->toMatchArray(['errors' => 0, 'topics' => []]);
});

it('el día de práctica es el de la institución', function (): void {
    ($this->make)();
    ($this->as)('ana');
    // 03:00 en UTC todavía es el día anterior en Lima
    $this->travelTo('2027-03-02 03:00:00 UTC');
    ($this->as)('ana');
    $p = ($this->begin)()->json('data');
    ($this->send)($p['id'], $p['questions'][0], 'Lima');
    expect(School::db()->table('daily_activity')->where('user_id', $this->ana)->value('activity_date'))->toBe('2027-03-01');
});

it('con 40 temas la consulta sigue siendo una sola y corta', function (): void {
    foreach (range(1, 40) as $n) {
        ($this->make)(topic: ($this->addTopic)("Tema $n"));
    }
    ($this->as)('ana');
    $count = 0;
    DB::listen(function () use (&$count): void {
        $count++;
    });
    expect(($this->map)()['topics'])->toHaveCount(40)->and($count)->toBeLessThan(60);
});
