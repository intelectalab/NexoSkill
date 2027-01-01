<?php

declare(strict_types=1);

use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->docente = $this->school->person('TEACHER', 'docente@ejemplo.test');
    foreach (['ana', 'beto'] as $who) {
        $this->$who = $this->school->person(email: "$who@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $made = $this->school->call('POST', '/courses', ['title' => 'Historia'])->json('data');
    $this->course = $made['id'];
    $this->first = $made['sections'][0]['id'];
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana, $this->beto]]);
    $this->show = fn () => $this->school->call('POST', "/courses/{$this->course}/publish");
    $this->items = fn (?string $course = null): array => array_merge([], ...array_column($this->school->call('GET', '/courses/'.($course ?? $this->course))->json('data.sections'), 'items'));
    $this->cards = fn (int $n): array => array_map(fn (int $i): array => ['kind' => 'single', 'stem' => "Pregunta $i", 'options' => [['text' => 'Sí', 'right' => true], ['text' => 'No', 'right' => false], ['text' => '', 'right' => false]]], range(1, $n));
    $this->body = fn (array $shared, array $rule = [], string $title = 'Partida'): array => ['section_id' => $this->first, 'type' => 'GAME', 'title' => $title, 'shared' => ['text' => '', 'mode' => 'SCHEDULED', 'seconds' => 20, ...$shared], 'rule' => $rule];
    $this->add = function (array $shared, array $rule = []): string {
        $this->school->call('POST', "/courses/{$this->course}/items", ($this->body)($shared, $rule))->assertCreated();

        return collect(($this->items)())->firstWhere('type', 'GAME')['id'];
    };
    $this->see = fn (string $item): array => $this->school->call('GET', "/courses/{$this->course}/game/$item")->assertOk()->json('data');
    $this->run = fn (string $item, string $what = '', array $body = []) => $this->school->call('POST', "/courses/{$this->course}/game/$item/run".($what === '' ? '' : "/$what"), $body);
    /** Responde la que está abierta y pasa a la que sigue */
    $this->turn = function (string $item, array $run, bool $right = true, int $wait = 4): array {
        $this->travel($wait)->seconds();
        // Al abrirse se pide: recién ahí llega
        expect($run['question'])->toBeNull();
        $run = ($this->run)($item)->assertOk()->json('data');
        $said = ($this->run)($item, 'answers', ['question' => $run['question']['id'], 'response' => ['selected' => idOf($run['question']['prompt']['options'], $right ? 'Sí' : 'No')]])->assertOk()->json('data');
        expect($said['phase'])->toBe('RESULT')->and($said['result']['state'])->toBe($right ? 'CORRECT' : 'WRONG');

        return ($this->run)($item, 'next', ['from' => $run['position']])->assertOk()->json('data');
    };
    $this->travelTo(now()->startOfSecond());
});

it('las preguntas se escriben sin símbolos, y a la incompleta se le dice qué le falta', function (): void {
    ($this->show)();
    $tf = ['kind' => 'tf', 'stem' => '* El sol es una estrella', 'value' => true];
    $many = ['kind' => 'multi', 'stem' => '¿Cuáles son mamíferos?', 'options' => [['text' => 'Perro', 'right' => true], ['text' => 'Gato', 'right' => true], ['text' => '- Trucha', 'right' => false]]];
    $post = fn (string $to, array $body) => $this->school->call('POST', "/courses/{$this->course}/live-games/written$to", ['count' => 10, 'seconds' => 20, ...$body]);
    $post('/check', ['cards' => [...($this->cards)(1), $tf, $many], 'written' => "¿Pegada?\n* Sí\n- No"])->assertOk()->assertExactJson(['data' => ['ready' => 4, 'problems' => []]]);
    $game = $post('', ['cards' => [...($this->cards)(1), $tf, $many], 'written' => "¿Pegada?\n* Sí\n- No"])->assertCreated()->json('data.id');
    expect($this->school->call('GET', "/live-games/$game/host")->json('data.total'))->toBe(4);
    $kept = School::db()->table('questions as q')->join('question_versions as v', 'v.question_id', '=', 'q.id')->where('q.tenant_id', $this->school->tenant)->selectRaw("q.status, v.kind, v.prompt_json->>'stem' as stem, v.prompt_json->'statements'->0->>'text' as said")->get();
    expect($kept->pluck('status')->unique()->all())->toBe(['DRAFT'])->and($kept->pluck('kind')->sort()->values()->all())->toBe(['multi', 'single', 'single', 'tf'])->and($kept->pluck('said')->filter()->values()->all())->toBe(['* El sol es una estrella']);

    foreach ([
        ['cards.0', ['kind' => 'single', 'stem' => '¿Cuál?', 'options' => [['text' => 'Uno', 'right' => false], ['text' => 'Dos', 'right' => false]]]],
        ['cards.0', ['kind' => 'single', 'stem' => '', 'options' => []]],
        ['cards.0', ['kind' => 'tf', 'stem' => 'Sí o no', 'value' => null]],
        ['cards.0', ['kind' => 'essay', 'stem' => 'Cuenta']],
    ] as [$field, $card]) {
        $post('', ['cards' => [$card]])->assertUnprocessable()->assertJsonValidationErrorFor($field);
    }
    $post('', ['cards' => []])->assertUnprocessable()->assertJsonValidationErrorFor('written');
});

it('programada: cada alumno la juega solo, en otro orden, con el reloj del servidor y sin ver la correcta', function (): void {
    $game = ($this->add)(['add' => ['cards' => ($this->cards)(8)]], ['opens_at' => now()->addHour()->toIso8601String(), 'closes_at' => now()->addDays(3)->toIso8601String()]);
    $after = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->first, 'type' => 'TEXT', 'title' => 'Módulo 3', 'text' => 'Hola', 'rule' => ['conditions' => ['join' => 'ALL', 'list' => [['kind' => 'DONE', 'item' => $game]]]]])->assertCreated();
    $after = collect(($this->items)())->firstWhere('title', 'Módulo 3')['id'];
    ($this->show)()->assertOk();
    expect($this->school->call('POST', "/courses/{$this->course}/live-games", ['quiz' => $game, 'item' => $game, 'count' => 5, 'seconds' => 20])->assertConflict()->json('code'))->toBe('SCHEDULED');
    $lock = fn (string $id): ?array => collect($this->school->call('GET', "/learn/courses/{$this->course}")->json('data.sections'))->flatMap(fn (array $s): array => $s['items'])->firstWhere('id', $id)['lock'];
    $order = fn (string $who): array => School::db()->table('game_run_questions as q')->join('game_runs as r', 'r.id', '=', 'q.run_id')->where('r.tenant_id', $this->school->tenant)->where('r.user_id', $who)->orderBy('q.position')->pluck('q.question_version_id')->all();

    ($this->as)('ana');
    ($this->run)($game)->assertStatus(423);
    $this->travel(2)->hours();
    ($this->as)('ana');
    expect($lock($after)['reason'])->toBe('CONDITIONS');
    $seen = ($this->see)($game);
    expect($seen)->toMatchArray(['mode' => 'SCHEDULED', 'total' => 8, 'seconds' => 20, 'run' => null, 'top' => [], 'done' => false]);
    $run = ($this->run)($game)->assertOk()->assertDontSee('"correct"', false)->json('data');
    expect($run)->toMatchArray(['phase' => 'QUESTION', 'position' => 1, 'total' => 8, 'streak' => 0, 'result' => null, 'question' => null]);
    // Durante la cuenta no viaja ni vale, tampoco se salta. La red se demora y no le quita tiempo: corre desde que se entrega
    $this->travel(2)->seconds();
    expect(($this->see)($game)['run']['question'])->toBeNull();
    $hidden = School::db()->table('game_run_questions')->where('tenant_id', $this->school->tenant)->where('position', 1)->value('id');
    ($this->run)($game, 'answers', ['question' => $hidden, 'response' => ['selected' => 'x']])->assertConflict();
    $this->travel(6)->seconds();
    ($this->run)($game, 'next', ['from' => 1])->assertJsonPath('data.position', 1);
    $run = ($this->run)($game)->json('data');
    expect($run['question'])->not->toBeNull()->and($run['closes'] - $run['now'])->toBe(20_000);
    // Recargar no da más tiempo
    $this->travel(8)->seconds();
    expect(($this->run)($game)->json('data.closes'))->toBe($run['closes'])->and(($this->see)($game)['run']['closes'])->toBe($run['closes']);
    ($this->run)($game, 'next', ['from' => 1])->assertJsonPath('data.position', 1);

    $said = ($this->run)($game, 'answers', ['question' => $run['question']['id'], 'response' => ['selected' => idOf($run['question']['prompt']['options'], 'No')]])->assertOk()->json('data');
    expect($said['result'])->toBe(['state' => 'WRONG', 'won' => 0])->and(json_encode($said))->not->toContain('solution');
    ($this->run)($game, 'answers', ['question' => $run['question']['id'], 'response' => ['selected' => idOf($run['question']['prompt']['options'], 'Sí')]])->assertConflict()->assertJsonPath('code', 'ALREADY_ANSWERED');
    // Con participar ya se abre lo que sigue
    expect($lock($after))->toBeNull();
    $run = ($this->run)($game, 'next', ['from' => 1])->json('data');
    ($this->run)($game, 'next', ['from' => 1])->assertJsonPath('data.position', 2);
    foreach (range(2, 3) as $n) {
        $run = ($this->turn)($game, $run);
    }
    expect($run)->toMatchArray(['position' => 4, 'streak' => 2, 'hits' => 2]);
    // La cuarta se le pasa
    $this->travel(4)->seconds();
    $run = ($this->run)($game)->json('data');
    $this->travel(24)->seconds();
    $late = ($this->run)($game, 'answers', ['question' => $run['question']['id'], 'response' => ['selected' => idOf($run['question']['prompt']['options'], 'Sí')]])->assertConflict();
    expect($late->json('code'))->toBe('QUESTION_CLOSED');
    $run = ($this->run)($game, 'next', ['from' => 4])->json('data');
    foreach (range(5, 8) as $n) {
        $run = ($this->turn)($game, $run);
    }
    expect($run)->toMatchArray(['phase' => 'FINISHED', 'hits' => 6]);
    $mine = ($this->see)($game);
    // El podio se ve desde el primer día; la correcta, no
    expect($mine)->toMatchArray(['players' => 1, 'place' => 1, 'done' => true, 'review' => null])->and($mine['top'][0])->toMatchArray(['place' => 1, 'me' => true, 'points' => $run['points']]);
    // Un solo intento
    ($this->run)($game)->assertOk()->assertJsonPath('data.phase', 'FINISHED');

    // Beto entra dos minutos antes del cierre, y termina
    ($this->as)('docente');
    $closes = collect(($this->items)())->firstWhere('id', $game)['rule']['closes_at'];
    $this->travelTo(Carbon\Carbon::parse($closes)->subSeconds(20));
    ($this->as)('beto');
    expect(($this->see)($game)['top'])->toHaveCount(1);
    $run = ($this->run)($game)->assertOk()->json('data');
    expect($order($this->beto))->not->toBe($order($this->ana))->toEqualCanonicalizing($order($this->ana));
    foreach (range(1, 8) as $n) {
        $run = ($this->turn)($game, $run, wait: 3);
        // La pantalla del curso también lo deja volver después del cierre
        $n === 7 && $this->school->call('GET', "/learn/courses/{$this->course}/items/$game")->assertOk() && expect(($this->see)($game))->toMatchArray(['closed' => true, 'review' => null]);
    }
    $all = ($this->see)($game);
    expect($all)->toMatchArray(['players' => 2, 'place' => 1])->and($all['run']['hits'])->toBe(8)->and($all['review'])->toHaveCount(8)->and($all['review'][0]['result']['state'])->toBe('CORRECT');

    ($this->as)('docente');
    $people = array_column(($this->see)($game)['people'], null, 'id');
    expect($people[$this->ana])->toMatchArray(['state' => 'PLAYED', 'hits' => 6, 'total' => 8])->and($people[$this->beto])->toMatchArray(['state' => 'PLAYED', 'hits' => 8]);
    // Ni nota ni cambio de preguntas con gente que ya jugó
    expect(json_encode($this->school->call('GET', "/courses/{$this->course}/gradebook")->json()))->not->toContain($game);
    $this->school->call('DELETE', "/items/$game")->assertUnprocessable();
    $ids = array_column(collect(($this->items)())->firstWhere('id', $game)['shared']['questions'], 'id');
    $this->school->call('PUT', "/items/$game", ($this->body)(['questions' => array_slice($ids, 0, 3)]))->assertOk();
    ($this->show)()->assertOk()->assertJsonPath('data.problem', fn (string $why): bool => str_contains($why, 'ya la jugaron'));
    ($this->as)('ana');
    expect(($this->see)($game)['total'])->toBe(8);
});

it('después del cierre no se empieza, y a quien se va a la mitad se le termina sola', function (): void {
    $game = ($this->add)(['add' => ['cards' => ($this->cards)(3)]], ['closes_at' => now()->addHour()->toIso8601String()]);
    ($this->show)()->assertOk();
    ($this->as)('ana');
    $run = ($this->run)($game)->json('data');
    ($this->turn)($game, $run);
    ($this->as)('beto');
    ($this->run)($game)->assertOk();
    $this->travel(5)->minutes();
    expect(($this->see)($game))->toMatchArray(['players' => 0]);
    // Al volver siguió donde iba: los diez minutos cuentan desde ahí
    $this->travel(11)->minutes();
    $seen = ($this->see)($game);
    expect($seen)->toMatchArray(['players' => 2, 'done' => false, 'place' => null])->and($seen['run']['phase'])->toBe('FINISHED')->and($seen['top'])->toHaveCount(1);
    ($this->as)('docente');
    expect(array_column(($this->see)($game)['people'], 'state', 'id'))->toEqual([$this->ana => 'PLAYED', $this->beto => 'LEFT']);
    $this->school->call('POST', "/courses/{$this->course}/game/$game/done", ['students' => [$this->beto]])->assertOk();

    $late = $this->school->person(email: 'tarde@ejemplo.test');
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$late]]);
    $this->travel(2)->hours();
    ($this->as)('tarde');
    ($this->run)($game)->assertConflict()->assertJsonPath('code', 'ITEM_CLOSED');
    ($this->run)($game, 'next', ['from' => 1])->assertNotFound();
    ($this->as)('docente');
    ($this->run)($game)->assertForbidden();
});

it('las preguntas se eligen al crearla, viajan al copiar y no se borran mientras se usan', function (): void {
    $bank = $this->school->call('GET', '/bank')->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['title' => 'Capitales', 'before' => []])->json('topic_id');
    foreach (range(1, 3) as $n) {
        $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single', ['stem' => "Banco $n"]))->assertCreated();
    }
    $this->school->call('POST', "/courses/{$this->course}/items", ($this->body)([]))->assertUnprocessable()->assertJsonValidationErrorFor('shared.questions');
    $this->school->call('POST', "/courses/{$this->course}/items", ($this->body)(['add' => ['cards' => [['kind' => 'single', 'stem' => '¿A?', 'options' => [['text' => 'x'], ['text' => 'y']]]]]]))->assertUnprocessable()->assertJsonValidationErrorFor('shared.add.cards.0');
    $game = ($this->add)(['add' => ['topics' => [$topic], 'count' => 2, 'cards' => ($this->cards)(1)]], ['closes_at' => now()->addDay()->toIso8601String()]);
    $saved = collect(($this->items)())->firstWhere('id', $game)['shared'];
    expect($saved['questions'])->toHaveCount(3)->and($saved['questions'][0]['stem'])->toBe('Pregunta 1');
    $written = $saved['questions'][0]['id'];
    // Guardar otra vez no las vuelve a sortear; quitar una, la quita
    $this->school->call('PUT', "/items/$game", ($this->body)(['questions' => $saved['questions']], ['closes_at' => now()->addDay()->toIso8601String()]))->assertOk();
    expect(collect(($this->items)())->firstWhere('id', $game)['shared']['questions'])->toBe($saved['questions']);
    $this->school->call('DELETE', "/questions/$written")->assertUnprocessable()->assertJsonPath('errors.question.0', 'Está en uso. Quítala antes de: «Partida» de «Historia».');

    $copy = $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Otro'])->assertSuccessful()->json('data.id');
    $there = collect(($this->items)($copy))->firstWhere('type', 'GAME')['shared'];
    expect($there)->toMatchArray(['mode' => 'SCHEDULED', 'seconds' => 20])->and(array_column($there['questions'], 'stem'))->toBe(array_column($saved['questions'], 'stem'))->and($there['questions'][0]['id'])->not->toBe($written);
    // Traída a otro curso, la que se escribió también va
    $made = $this->school->call('POST', '/courses', ['title' => 'Tercero'])->json('data');
    $this->school->call('POST', "/courses/{$made['id']}/bring", ['from' => $this->course, 'section_id' => $made['sections'][0]['id'], 'items' => [$game]])->assertSuccessful();
    expect(collect(($this->items)($made['id']))->firstWhere('type', 'GAME')['shared']['questions'])->toHaveCount(3);
    $this->school->call('POST', "/courses/$copy/publish")->assertOk();
    ($this->show)()->assertOk();
    // La fecha de cierre sale en el calendario
    expect(json_encode($this->school->call('GET', '/calendar?from='.now()->toIso8601ZuluString().'&to='.now()->addDays(3)->toIso8601ZuluString())->assertOk()->json('data')))->toContain($game);

    // Pasarla a «En clase» mientras nadie jugó
    $this->school->call('PUT', "/items/$game", ($this->body)(['mode' => 'CLASS']))->assertOk();
    expect(collect(($this->items)())->firstWhere('id', $game)['shared'])->toMatchArray(['mode' => 'CLASS'])->not->toHaveKey('questions');
});

it('quien enseña y estudia no puede meter en su partida las que le pueden tomar', function (): void {
    ($this->as)('docente');
    $bank = $this->school->call('GET', '/bank')->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['title' => 'Examen', 'before' => []])->json('topic_id');
    $asked = $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single', ['stem' => 'Secreta']))->json('data.id');
    $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->first, 'type' => 'QUIZ', 'title' => 'Examen', 'graded' => ['questions' => [['id' => $asked, 'points' => 1]], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END']])->assertCreated();
    ($this->show)()->assertOk();
    $both = $this->school->person('TEACHER', 'ambos@ejemplo.test');
    School::asSystem(fn ($db) => $db->table('enrollments')->insert(['tenant_id' => $this->school->tenant, 'course_id' => $this->course, 'student_id' => $both, 'status' => 'ACTIVE']));
    ($this->as)('ambos');
    $own = $this->school->call('POST', '/courses', ['title' => 'Mío'])->json('data');
    $body = [...($this->body)(['questions' => [$asked]]), 'section_id' => $own['sections'][0]['id']];
    $this->school->call('POST', "/courses/{$own['id']}/items", $body)->assertUnprocessable()->assertJsonValidationErrorFor('shared.questions');
});

it('borrar del banco lo que se escribió para una partida no rompe lo ya jugado', function (): void {
    $game = ($this->add)(['add' => ['cards' => ($this->cards)(2)]], ['closes_at' => now()->addHour()->toIso8601String()]);
    ($this->show)()->assertOk();
    $live = $this->school->call('POST', "/courses/{$this->course}/live-games/written", ['seconds' => 20, 'cards' => [['kind' => 'tf', 'stem' => 'En clase', 'value' => true]]])->assertCreated()->json('data.id');
    ($this->as)('ana');
    $run = ($this->run)($game)->json('data');
    foreach ([1, 2] as $n) {
        $run = ($this->turn)($game, $run);
    }
    ($this->as)('docente');
    $status = fn (): array => School::db()->table('questions as q')->join('question_versions as v', 'v.question_id', '=', 'q.id')->where('q.tenant_id', $this->school->tenant)->selectRaw("q.id, q.status, coalesce(v.prompt_json->'statements'->0->>'text', v.prompt_json->>'stem') as said")->get()->keyBy('said')->all();
    // Una sale del borrador de la partida y se borra; las otras dos, de golpe
    $ids = array_map(fn (stdClass $q): string => $q->id, $status());
    $this->school->call('PUT', "/items/$game", ($this->body)(['mode' => 'CLASS']))->assertOk();
    $this->school->call('DELETE', "/questions/{$ids['Pregunta 1']}")->assertSuccessful();
    $bank = School::db()->table('question_banks')->where('tenant_id', $this->school->tenant)->where('course_id', $this->course)->value('id');
    $this->school->call('POST', "/banks/$bank/questions/several", ['question_ids' => [$ids['Pregunta 2'], $ids['En clase']], 'do' => 'remove'])->assertSuccessful();
    expect(array_column($status(), 'status'))->toBe(['ARCHIVED', 'ARCHIVED', 'ARCHIVED']);
    expect($this->school->call('GET', "/live-games/$live/host")->assertOk()->json('data.total'))->toBe(1);
    $this->travel(2)->hours();
    ($this->as)('ana');
    expect(($this->see)($game)['review'])->toHaveCount(2);

    // Una que nadie jugó sí se borra
    ($this->as)('docente');
    $other = $this->school->call('POST', "/banks/$bank/questions", question(School::db()->table('skills')->where('tenant_id', $this->school->tenant)->value('id'), 'single', ['publish' => false]))->assertCreated()->json('data.id');
    $this->school->call('DELETE', "/questions/$other")->assertSuccessful();
    expect(School::db()->table('questions')->where('tenant_id', $this->school->tenant)->where('id', $other)->exists())->toBeFalse();
});
