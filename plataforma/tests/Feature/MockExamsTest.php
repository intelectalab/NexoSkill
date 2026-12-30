<?php

declare(strict_types=1);

use App\Modules\Questions\Application\CloseQuizzes;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    School::$audio = $this->school->file($this->teacher);
    $this->people = [];
    foreach (['ana', 'beto', 'carla'] as $name) {
        $this->people[$name] = $this->school->person(email: "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    /** Un curso publicado que solo tiene simulacros, con todos adentro */
    $this->course = $this->school->call('POST', '/courses', ['title' => 'Admisión', 'mode' => 'MOCKS'])->assertCreated()->json('data.id');
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => array_values($this->people)]);
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $topic = fn (string $title): string => $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Geografía', 'title' => $title, 'before' => []])->assertCreated()->json('topic_id');
    [$this->capitals, $this->rivers] = [$topic('Capitales'), $topic('Ríos')];
    $this->make = fn (int $times, string $topic, array $over = [], string $kind = 'single', ?string $bank = null): array => array_map(
        fn (): string => $this->school->call('POST', '/banks/'.($bank ?? $this->bank).'/questions', question($topic, $kind, $over))->assertCreated()->json('data.id'), range(1, $times));
    $this->area = fn (array $over = []): array => ['name' => 'Capitales', 'topics' => [$this->capitals], 'level' => 'ANY', 'count' => 3, 'points' => 4, 'questions' => [], ...$over];
    $this->data = fn (array $over = []): array => [
        'title' => 'Admisión 1', 'instructions' => '', 'course_id' => $this->course, 'penalty' => 0.25, 'pass' => null, 'minutes' => 30, 'attempts' => 1, 'opens_at' => null, 'closes_at' => null,
        'answers' => 'END', 'show_rank' => true, 'areas' => [($this->area)()], 'publish' => true, ...$over,
    ];
    $this->save = fn (array $over = []): TestResponse => $this->school->call('POST', '/mocks', ($this->data)($over));
    $this->mock = fn (array $over = []): string => ($this->save)($over)->assertCreated()->json('data.mocks.0.id');
    $this->mine = fn (): array => $this->school->call('GET', '/mocks')->assertOk()->json('data.mocks');
    $this->begin = fn (string $mock): TestResponse => $this->school->call('POST', "/mocks/$mock/attempts");
    $this->open = fn (string $attempt): array => $this->school->call('GET', "/mock-attempts/$attempt")->assertOk()->json('data');
    $this->put = fn (string $attempt, array $q, string $text): TestResponse => $this->school->call('PUT', "/quiz-attempts/$attempt/questions/{$q['id']}", ['response' => ['selected' => idOf($q['prompt']['options'], $text)]]);
    /** Rinde y entrega: por cada pregunta, «Lima» acierta, otra ciudad falla y null la deja en blanco */
    $this->play = function (string $mock, array $answers): array {
        $attempt = ($this->begin)($mock)->assertOk()->json('data.id');
        foreach (($this->open)($attempt)['attempt']['questions'] as $i => $q) {
            if (($answers[$i] ?? null) !== null) {
                ($this->put)($attempt, $q, $answers[$i])->assertOk();
            }
        }
        $this->school->call('POST', "/quiz-attempts/$attempt/finish")->assertNoContent();

        return ($this->open)($attempt);
    };
});

it('2 aciertos de 4 puntos, 3 errores de 0.25 y 1 en blanco dan 7.25', function (): void {
    ($this->make)(3, $this->capitals);
    ($this->make)(3, $this->rivers);
    $id = ($this->mock)(['pass' => 8, 'areas' => [($this->area)(), ($this->area)(['name' => 'Ríos', 'topics' => [$this->rivers]])]]);
    ($this->as)('ana');
    expect(($this->mine)()[0])->toMatchArray(['id' => $id, 'state' => 'OPEN', 'questions' => 6, 'max' => 24, 'penalty' => 0.25, 'attempts_left' => 1, 'areas' => [['name' => 'Capitales', 'questions' => 3], ['name' => 'Ríos', 'questions' => 3]]]);

    $done = ($this->play)($id, ['Lima', 'Lima', 'Puno', 'Puno', 'Cusco', null]);
    expect($done['result'])->toMatchArray(['points' => 7.25, 'max' => 24, 'passed' => false, 'rank' => ['place' => 1, 'of' => 1]])
        ->and($done['result']['areas'])->toBe([
            ['name' => 'Capitales', 'right' => 2, 'wrong' => 1, 'blank' => 0, 'partial' => 0, 'total' => 3, 'points' => 7.75, 'max' => 12],
            ['name' => 'Ríos', 'right' => 0, 'wrong' => 2, 'blank' => 1, 'partial' => 0, 'total' => 3, 'points' => -0.5, 'max' => 12],
        ])->and($done['attempt'])->toMatchArray(['running' => false, 'answers_shown' => true])->and($done['attempt']['questions'][0]['result']['state'])->toBe('CORRECT')
        ->and(($this->mine)()[0])->toMatchArray(['state' => 'USED', 'attempts_left' => 0])->and(($this->mine)()[0]['attempts'][0])->toMatchArray(['points' => 7.25, 'max' => 24]);
    ($this->begin)($id)->assertConflict()->assertJsonPath('code', 'NO_ATTEMPTS');
    // No toca lo que domina, sus notas ni sus errores por repasar
    expect($this->school->call('GET', '/practice')->json('data'))->toMatchArray(['errors' => 0, 'today' => 0]);
});

it('el puntaje puede quedar bajo cero y se guarda tal cual', function (): void {
    ($this->make)(3, $this->capitals);
    $id = ($this->mock)(['penalty' => 1]);
    ($this->as)('ana');
    expect(($this->play)($id, ['Puno', 'Puno', 'Puno']))->result->toMatchArray(['points' => -3, 'max' => 12])->attempt->toMatchArray(['percent' => 0]);
});

it('una respuesta con aciertos parciales suma su parte y no descuenta', function (): void {
    ($this->make)(1, $this->capitals, [], 'multi');
    $id = ($this->mock)(['areas' => [($this->area)(['count' => 1])]]);
    ($this->as)('ana');
    $attempt = ($this->begin)($id)->json('data.id');
    $q = ($this->open)($attempt)['attempt']['questions'][0];
    $this->school->call('PUT', "/quiz-attempts/$attempt/questions/{$q['id']}", ['response' => ['selected' => [idOf($q['prompt']['options'], '2')]]])->assertOk();
    $this->school->call('POST', "/quiz-attempts/$attempt/finish")->assertNoContent();
    $result = ($this->open)($attempt)['result'];
    expect($result['points'])->toBeGreaterThan(0)->toBeLessThan(4)->and($result['areas'][0])->toMatchArray(['right' => 0, 'wrong' => 0, 'partial' => 1]);
});

it('no se publica si un área no tiene preguntas suficientes, y dice cuál', function (): void {
    ($this->make)(3, $this->capitals);
    ($this->make)(1, $this->rivers);
    ($this->save)(['areas' => [($this->area)(), ($this->area)(['name' => 'Ríos', 'topics' => [$this->rivers], 'count' => 2])]])
        ->assertUnprocessable()->assertJsonPath('errors.publish.0', 'En «Ríos» hay 1 pregunta de ese nivel y pides 2. Pide menos, cambia el nivel o agrega categorías.');
    // Dos áreas con los mismos temas se reparten las mismas preguntas
    ($this->save)(['areas' => [($this->area)(['count' => 2]), ($this->area)(['name' => 'Repaso', 'count' => 2])]])->assertUnprocessable()->assertJsonPath('errors.publish.0', fn (string $m): bool => str_contains($m, 'se necesitan 4'));
    // Nada quedó a medias, y en borrador sí se guarda
    expect(($this->save)(['publish' => false, 'areas' => [($this->area)(['count' => 9])]])->assertCreated()->json('data.mocks'))->toHaveCount(1);
});

it('las preguntas al azar no se repiten entre áreas, son del nivel pedido y quedan fijas en el intento', function (): void {
    ($this->make)(4, $this->capitals, ['level' => 2]);
    ($this->make)(2, $this->capitals, ['level' => 5]);
    $id = ($this->mock)(['attempts' => null, 'areas' => [($this->area)(['level' => 'BASIC', 'count' => 2]), ($this->area)(['name' => 'Más', 'level' => 'MIDDLE', 'count' => 2]), ($this->area)(['name' => 'Difícil', 'level' => 'HIGH', 'count' => 2])]]);
    ($this->as)('ana');
    $attempt = ($this->begin)($id)->json('data.id');
    $ids = fn (): array => array_column(($this->open)($attempt)['attempt']['questions'], 'id');
    $before = $ids();
    expect(($this->begin)($id)->json('data.id'))->toBe($attempt)->and($ids())->toBe($before)->and($before)->toHaveCount(6);
    $rows = School::db()->table('submission_items as i')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')->join('questions as q', 'q.id', '=', 'v.question_id')->where('i.submission_id', $attempt)->orderBy('i.position')->get(['q.id', 'q.complexity_level']);
    expect($rows->pluck('id')->unique())->toHaveCount(6)->and($rows->pluck('complexity_level')->all())->toBe([2, 2, 2, 2, 5, 5]);
});

it('las elegidas una por una van en su orden; no entra una de cuestionario ni una que califica el docente', function (): void {
    $picked = ($this->make)(3, $this->rivers);
    [$essay] = ($this->make)(1, $this->rivers, [], 'essay');
    $area = fn (array $questions): array => ['areas' => [($this->area)(['name' => 'Ríos', 'topics' => [], 'questions' => $questions])]];
    ($this->save)($area([$picked[0], $essay]))->assertUnprocessable()->assertJsonValidationErrors('areas.0.questions');
    $order = [$picked[2], $picked[0]];
    $id = ($this->mock)($area($order));
    ($this->as)('ana');
    $attempt = ($this->begin)($id)->json('data.id');
    expect(School::db()->table('submission_items as i')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')->where('i.submission_id', $attempt)->orderBy('i.position')->pluck('v.question_id')->all())->toBe($order);
});

it('solo se rinde entre sus fechas; las respuestas se ven al cerrar y el tiempo no pasa del cierre', function (): void {
    ($this->make)(3, $this->capitals);
    $this->travelTo(now()->startOfMinute());
    ($this->save)(['answers' => 'CLOSE'])->assertUnprocessable()->assertJsonValidationErrors('closes_at');
    ($this->save)(['opens_at' => now()->addHour()->toIso8601String(), 'closes_at' => now()->addHour()->addMinutes(20)->toIso8601String()])->assertUnprocessable()->assertJsonValidationErrors('closes_at');
    $id = ($this->mock)(['answers' => 'CLOSE', 'opens_at' => now()->addHour()->toIso8601String(), 'closes_at' => now()->addHours(2)->toIso8601String()]);
    ($this->as)('ana');
    expect(($this->mine)()[0]['state'])->toBe('SOON');
    ($this->begin)($id)->assertConflict()->assertJsonPath('code', 'MOCK_NOT_OPEN');
    expect(array_column($this->school->call('GET', '/calendar?'.http_build_query(['from' => now()->toIso8601String(), 'to' => now()->addDay()->toIso8601String()]))->json('data'), 'kind'))->toBe(['OPENS', 'CLOSES']);

    $this->travel(110)->minutes();
    $attempt = ($this->begin)($id)->assertOk()->json('data.id');
    $view = ($this->open)($attempt);
    expect($view['attempt']['seconds_left'])->toBe(600)->and($view['result'])->toBeNull();
    ($this->put)($attempt, $view['attempt']['questions'][0], 'Lima');
    $this->school->call('POST', "/quiz-attempts/$attempt/finish");
    $done = ($this->open)($attempt);
    expect($done['attempt'])->toMatchArray(['answers_shown' => false, 'questions' => []])->and($done['result']['points'])->toEqual(4);
    $this->travel(11)->minutes();
    expect(($this->open)($attempt)['attempt']['questions'])->toHaveCount(3)->and(($this->mine)()[0]['state'])->toBe('CLOSED');
    ($this->as)('beto');
    ($this->begin)($id)->assertConflict()->assertJsonPath('code', 'MOCK_CLOSED');
});

it('al acabarse el tiempo lo entrega el servidor con lo guardado', function (): void {
    ($this->make)(3, $this->capitals);
    $id = ($this->mock)(['minutes' => 10]);
    ($this->as)('ana');
    $attempt = ($this->begin)($id)->json('data.id');
    ($this->put)($attempt, ($this->open)($attempt)['attempt']['questions'][0], 'Lima');
    // La base usa su propio reloj
    School::db()->table('submissions')->where('id', $attempt)->update(['started_at' => now()->subMinutes(12), 'expires_at' => now()->subMinutes(2)]);
    app()->call([new CloseQuizzes, 'handle']);
    $row = School::db()->table('submissions')->where('id', $attempt)->sole();
    expect($row->status)->toBe('FINISHED')->and($row->end_reason)->toBe('TIME')->and((float) $row->points_obtained)->toEqual(4);
});

it('cada quien ve solo su puesto; los empatados lo comparten y vale el mejor intento', function (): void {
    ($this->make)(3, $this->capitals);
    $id = ($this->mock)(['attempts' => 2]);
    foreach (['ana' => ['Lima', 'Lima'], 'beto' => ['Lima', 'Lima'], 'carla' => ['Lima']] as $who => $answers) {
        ($this->as)($who);
        $last = ($this->play)($id, $answers);
    }
    expect($last['result']['rank'])->toBe(['place' => 3, 'of' => 3]);
    $better = ($this->play)($id, ['Lima', 'Lima', 'Lima']);
    expect($better['result'])->rank->toBe(['place' => 1, 'of' => 3])->and(json_encode($better))->not->toContain('ana@');

    ($this->as)('docente');
    $results = $this->school->call('GET', "/mocks/$id/results")->assertOk()->json('data');
    expect(array_column($results['students'], 'place'))->toBe([1, 2, 2])->and(array_column($results['students'], 'points'))->toEqual([12, 8, 8])->and($results['students'][0]['areas'][0])->toMatchArray(['right' => 3, 'total' => 3])
        ->and($results['hardest']['wrong'])->toBeGreaterThan(0);
    ($this->as)('otro');
    $this->school->call('GET', "/mocks/$id/results")->assertForbidden();
    $this->school->call('DELETE', "/mocks/$id")->assertForbidden();
    ($this->as)('admin');
    $this->school->call('GET', "/mocks/$id/results")->assertOk();
});

it('con intentos, las áreas no cambian: se duplica. Lo impide también la base', function (): void {
    ($this->make)(3, $this->capitals);
    $id = ($this->mock)();
    ($this->as)('ana');
    ($this->play)($id, ['Lima']);
    ($this->as)('docente');
    $this->school->call('PUT', "/mocks/$id", ($this->data)(['areas' => [($this->area)(['count' => 2])]]))->assertUnprocessable()->assertJsonValidationErrors('areas');
    $this->school->call('PUT', "/mocks/$id", ($this->data)(['penalty' => 1]))->assertUnprocessable();
    $this->school->call('PUT', "/mocks/$id", ($this->data)(['title' => 'Otro nombre', 'attempts' => 3]))->assertOk()->assertJsonPath('data.mocks.0.title', 'Otro nombre');
    expect(fn () => School::db()->table('mock_exam_areas')->where('mock_exam_id', $id)->delete())->toThrow('MOCK_HAS_ATTEMPTS');
});

it('la copia sale en borrador, sin fechas y con las mismas áreas', function (): void {
    ($this->make)(3, $this->capitals);
    $id = ($this->mock)(['answers' => 'CLOSE', 'closes_at' => now()->addWeek()->toIso8601String()]);
    $list = $this->school->call('POST', "/mocks/$id/duplicate")->assertCreated()->json('data.mocks');
    $copy = array_values(array_filter($list, fn (array $m): bool => $m['id'] !== $id))[0];
    expect($copy)->toMatchArray(['title' => 'Admisión 1 (copia)', 'status' => 'DRAFT', 'closes_at' => null, 'answers' => 'END', 'taken' => 0])->and($copy['areas'][0])->toMatchArray(['name' => 'Capitales', 'topics' => [$this->capitals], 'count' => 3]);
});

it('el de un curso lo ven solo sus alumnos, y sus preguntas no salen en uno para todos', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Historia'])->json('data.id');
    $this->school->call('POST', "/courses/$course/participants", ['student_ids' => [$this->people['ana']]]);
    $section = $this->school->call('GET', "/courses/$course")->json('data.sections.0.id');
    $this->school->call('POST', "/courses/$course/sections/$section/items", ['type' => 'LINK', 'title' => 'Mapa', 'content' => ['url' => 'https://ejemplo.test']]);
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    $bank = $this->school->call('GET', "/courses/$course/bank")->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'Historia', 'title' => 'Incas', 'before' => []])->json('topic_id');
    ($this->make)(3, $topic, [], 'single', $bank);
    $areas = ['areas' => [($this->area)(['name' => 'Incas', 'topics' => [$topic]])]];
    ($this->save)($areas)->assertUnprocessable()->assertJsonValidationErrors('areas.0.topics');
    $id = ($this->mock)([...$areas, 'course_id' => $course]);

    $notices = fn (string $who): int => School::db()->table('notifications')->where('user_id', $this->people[$who])->where('template_code', 'MOCK')->count();
    expect($notices('ana'))->toBe(1)->and($notices('beto'))->toBe(0);
    ($this->as)('ana');
    expect(($this->mine)()[0])->toMatchArray(['id' => $id, 'course' => 'Historia']);
    ($this->as)('beto');
    expect(($this->mine)())->toBe([]);
    ($this->begin)($id)->assertNotFound();
    ($this->as)('otro');
    $this->school->call('POST', '/mocks', ($this->data)([...$areas, 'course_id' => $course]))->assertForbidden();
});

it('ocultarlo no saca a quien ya empezó, y quitarlo conserva los resultados', function (): void {
    ($this->make)(3, $this->capitals);
    $id = ($this->mock)();
    ($this->as)('ana');
    $attempt = ($this->begin)($id)->json('data.id');
    ($this->as)('docente');
    $this->school->call('POST', "/mocks/$id/publish", ['on' => false])->assertOk();
    ($this->as)('ana');
    expect(($this->mine)()[0]['state'])->toBe('RUNNING');
    ($this->put)($attempt, ($this->open)($attempt)['attempt']['questions'][0], 'Lima')->assertOk();
    $this->school->call('POST', "/quiz-attempts/$attempt/finish")->assertNoContent();
    ($this->as)('beto');
    ($this->begin)($id)->assertNotFound();
    $this->school->call('GET', "/mock-attempts/$attempt")->assertNotFound();
    ($this->as)('docente');
    $this->school->call('DELETE', "/mocks/$id")->assertOk()->assertJsonPath('data.mocks', []);
    ($this->as)('ana');
    expect(($this->mine)()[0])->toMatchArray(['state' => 'GONE'])->and(($this->open)($attempt)['result']['points'])->toEqual(4);
});

it('el ejemplo muestra las preguntas sin decir la respuesta', function (): void {
    ($this->make)(3, $this->capitals);
    $id = ($this->mock)();
    $this->school->call('GET', "/mocks/$id/sample")->assertOk()->assertJsonCount(3, 'data')->assertJsonPath('data.0.area', 'Capitales')->assertDontSee(EXPLANATION)->assertDontSee(HINT);
    ($this->as)('ana');
    $this->school->call('GET', "/mocks/$id/sample")->assertForbidden();
});
