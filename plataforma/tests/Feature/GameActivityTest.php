<?php

declare(strict_types=1);

use Illuminate\Testing\TestResponse;
use Tests\Support\School;

const GAME_ACTIVITY_FIVE = <<<'TXT'
    ¿Cuál es la capital del Perú?
    * Lima
    - Cusco

    ¿Cuáles son mamíferos?
    * Perro
    * Gato
    - Trucha

    El sol es una estrella.
    Verdadero

    ¿Cuánto es dos más dos?
    - Tres
    * Cuatro

    ¿Quién escribió «Tradiciones peruanas»?
    * Ricardo Palma
    - César Vallejo
    TXT;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    foreach (['ana', 'beto'] as $who) {
        $this->$who = $this->school->person(email: "$who@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->topic = fn (string $title): string => $this->school->call('POST', "/banks/{$this->bank}/topics", ['title' => $title, 'before' => []])->assertCreated()->json('topic_id');
    $this->make = fn (string $topic, string $stem): string => $this->school->call('POST', "/banks/{$this->bank}/questions", question($topic, 'single', ['stem' => $stem]))->assertCreated()->json('data.id');
    $made = $this->school->call('POST', '/courses', ['title' => 'Historia'])->json('data');
    $this->course = $made['id'];
    $this->first = $made['sections'][0]['id'];
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana, $this->beto]]);
    $this->show = fn () => $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $this->items = fn (): array => array_merge([], ...array_column($this->school->call('GET', "/courses/{$this->course}")->json('data.sections'), 'items'));
    $this->add = function (string $type, string $title, array $more = [], array $rule = []): string {
        $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->first, 'type' => $type, 'title' => $title, ...$more, 'rule' => $rule])->assertCreated();

        return array_column(($this->items)(), 'id', 'title')[$title];
    };
    $this->open = fn (array $data): TestResponse => $this->school->call('POST', "/courses/{$this->course}/live-games", ['count' => 10, 'seconds' => 20, ...$data]);
    $this->write = fn (string $text, array $data = []): TestResponse => $this->school->call('POST', "/courses/{$this->course}/live-games/written", ['written' => $text, 'count' => 10, 'seconds' => 20, ...$data]);
    $this->look = fn (string $text): TestResponse => $this->school->call('POST', "/courses/{$this->course}/live-games/written/check", ['written' => $text]);
    $this->next = fn (string $game, int $from): array => $this->school->call('POST', "/live-games/$game/next", ['from' => $from])->assertOk()->json('data');
    $this->learn = fn (string $item): ?array => collect($this->school->call('GET', "/learn/courses/{$this->course}")->json('data.sections'))->flatMap(fn (array $s): array => $s['items'])->firstWhere('id', $item);
    /** Entra y responde bien la primera */
    $this->play = function (string $game): void {
        $question = $this->school->call('POST', "/live-games/$game/players")->assertOk()->json('data.question') ?? $this->school->call('GET', "/live-games/$game")->json('data.question');
        $this->school->call('POST', "/live-games/$game/answers", ['question' => $question['id'], 'response' => ['selected' => $question['prompt']['options'][0]['id']]])->assertNoContent();
    };
    $this->travelTo(now()->startOfSecond());
});

it('una partida del módulo abre lo que la espera al que jugó, y a quien faltó se la marca su docente', function (): void {
    $topic = ($this->topic)('Capitales');
    ($this->make)($topic, 'Una');
    $game = ($this->add)('GAME', 'Repaso en vivo', ['shared' => ['text' => 'Trae tu teléfono']]);
    $after = ($this->add)('TEXT', 'Módulo siguiente', ['text' => 'Hola'], ['conditions' => ['join' => 'ALL', 'list' => [['kind' => 'DONE', 'item' => $game]]]]);
    ($this->show)();
    $saved = collect(($this->items)())->firstWhere('id', $game);
    expect($saved['type'])->toBe('GAME')->and($saved['shared']['text'])->toBe('Trae tu teléfono')->and($saved['rule']['completion'])->toBe('SUBMIT');

    $id = ($this->open)(['topic' => $topic, 'item' => $game])->assertCreated()->json('data.id');
    $staff = $this->school->call('GET', "/courses/{$this->course}/game/$game")->assertOk()->json('data');
    expect(array_column($staff['games'], 'title'))->toBe(['Repaso en vivo'])->and(array_column($staff['people'], 'state'))->toBe(['MISSING', 'MISSING']);

    ($this->as)('ana');
    expect(($this->learn)($after)['lock']['reason'])->toBe('CONDITIONS');
    $this->school->call('GET', "/courses/{$this->course}/game/$game")->assertJsonPath('data.done', false)->assertJsonPath('data.games.0.id', $id)->assertJsonMissingPath('data.games.0.code')->assertJsonMissingPath('data.people');
    $this->school->call('POST', "/live-games/$id/players")->assertOk();
    // Entrar no alcanza: falta responder
    expect(($this->learn)($game)['done'])->toBeFalse();
    ($this->as)('docente');
    ($this->next)($id, 0);
    $this->travel(4)->seconds();
    ($this->as)('ana');
    ($this->play)($id);
    expect(($this->learn)($game)['done'])->toBeTrue()->and(($this->learn)($after)['lock'])->toBeNull();
    $this->school->call('GET', "/courses/{$this->course}/game/$game")->assertJsonPath('data.done', true);
    $this->school->call('POST', "/courses/{$this->course}/game/$game/done", ['students' => [$this->beto]])->assertForbidden();

    ($this->as)('beto');
    expect(($this->learn)($after)['lock']['reason'])->toBe('CONDITIONS');
    ($this->as)('otro');
    $this->school->call('POST', "/courses/{$this->course}/game/$game/done", ['students' => [$this->beto]])->assertForbidden();
    ($this->as)('docente');
    $this->school->call('POST', "/courses/{$this->course}/game/$game/done", ['students' => [$this->school->person(email: 'fuera@ejemplo.test')]])->assertNotFound();
    $marked = $this->school->call('POST', "/courses/{$this->course}/game/$game/done", ['students' => [$this->beto]])->assertOk()->json('data.people');
    expect(array_column($marked, 'state', 'id'))->toEqual([$this->ana => 'PLAYED', $this->beto => 'MARKED']);
    // Ya la jugaron: no se quita, se oculta
    $this->school->call('DELETE', "/items/$game")->assertUnprocessable();
    ($this->as)('beto');
    expect(($this->learn)($after)['lock'])->toBeNull();
});

it('la partida suelta no deja rastro, y la de una actividad cerrada u oculta no se abre', function (): void {
    $topic = ($this->topic)('Capitales');
    ($this->make)($topic, 'Una');
    $game = ($this->add)('GAME', 'Repaso', ['shared' => ['text' => '']]);
    $late = ($this->add)('GAME', 'Pasada', ['shared' => ['text' => '']], ['closes_at' => now()->subDay()->toIso8601String()]);
    $soon = ($this->add)('GAME', 'Futura', ['shared' => ['text' => '']], ['opens_at' => now()->addDay()->toIso8601String()]);
    $waits = ($this->add)('GAME', 'Con requisito', ['shared' => ['text' => '']], ['conditions' => ['join' => 'ALL', 'list' => [['kind' => 'DONE', 'item' => $game]]]]);
    ($this->show)();
    foreach ([$late, $soon] as $shut) {
        ($this->open)(['topic' => $topic, 'item' => $shut])->assertConflict()->assertJsonPath('code', 'ITEM_NOT_OPEN');
    }
    ($this->open)(['topic' => $topic, 'item' => $topic])->assertNotFound();
    $free = ($this->open)(['topic' => $topic])->json('data.id');
    $locked = ($this->open)(['topic' => $topic, 'item' => $waits])->assertCreated()->json('data.id');
    ($this->next)($free, 0);
    $this->travel(4)->seconds();

    ($this->as)('ana');
    // La que todavía no se le abre ni se le ofrece ni la deja entrar
    expect(array_column($this->school->call('GET', '/live-games')->json('data'), 'id'))->toBe([$free]);
    $this->school->call('POST', "/live-games/$locked/players")->assertConflict()->assertJsonPath('code', 'ITEM_LOCKED');
    ($this->play)($free);
    expect(($this->learn)($game)['done'])->toBeFalse()->and(School::db()->table('enrollment_progress')->where('tenant_id', $this->school->tenant)->count())->toBe(0);
});

it('viaja al duplicar el elemento y el curso, y al traerla de otro', function (): void {
    $game = ($this->add)('GAME', 'Repaso', ['shared' => ['text' => 'Trae tu teléfono']]);
    $this->school->call('POST', "/items/$game/copy")->assertSuccessful();
    expect(collect(($this->items)())->where('type', 'GAME')->pluck('shared.text')->all())->toBe(['Trae tu teléfono', 'Trae tu teléfono']);
    $copy = $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Otro'])->assertSuccessful()->json('data.id');
    $there = $this->school->call('GET', "/courses/$copy")->json('data.sections.0');
    expect(array_column($there['items'], 'type'))->toBe(['GAME', 'GAME']);
    $this->school->call('POST', "/courses/$copy/bring", ['from' => $this->course, 'section_id' => $there['id'], 'items' => [$game]])->assertSuccessful();
    expect($this->school->call('GET', "/courses/$copy")->json('data.sections.0.items'))->toHaveCount(3);
});

it('las preguntas salen de varias fuentes, repartidas y sin repetir', function (): void {
    [$one, $two] = [($this->topic)('Uno'), ($this->topic)('Dos')];
    foreach (range(1, 6) as $n) {
        ($this->make)($one, "uno $n");
    }
    foreach (range(1, 2) as $n) {
        ($this->make)($two, "dos $n");
    }
    $fixed = ($this->make)($two, 'del cuestionario');
    $quiz = ($this->add)('QUIZ', 'Examen', ['graded' => ['questions' => [['id' => $fixed, 'points' => 1]], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END']]);
    ($this->show)();
    $stems = fn (string $game): array => School::db()->table('live_game_questions as g')->join('question_versions as v', 'v.id', '=', 'g.question_version_id')->where('g.tenant_id', $this->school->tenant)->where('g.game_id', $game)->selectRaw("v.prompt_json->>'stem' as stem")->pluck('stem')->all();

    $made = ($this->open)(['topics' => [$one, $two], 'count' => 4])->assertCreated()->json('data.id');
    $mixed = $stems($made);
    expect($mixed)->toHaveCount(4)->and(array_filter($mixed, fn (string $s): bool => str_starts_with($s, 'dos')))->toHaveCount(2);
    expect($this->school->call('GET', "/live-games/$made/host")->json('data.title'))->toBe('Uno + Dos');
    // A una se le acaban: completa la otra
    expect($stems(($this->open)(['topics' => [$one, $two], 'count' => 10])->json('data.id')))->toHaveCount(8);
    $all = $stems(($this->open)(['topics' => [$one], 'quizzes' => [$quiz], 'count' => 10])->json('data.id'));
    expect($all)->toHaveCount(7)->toContain('del cuestionario')->and(array_unique($all))->toHaveCount(7);
    ($this->open)([])->assertUnprocessable()->assertJsonValidationErrorFor('quizzes');
});

it('las que se escriben en el momento se juegan como están y quedan en borrador en el banco del curso', function (): void {
    ($this->show)();
    ($this->look)(GAME_ACTIVITY_FIVE)->assertOk()->assertExactJson(['data' => ['ready' => 5, 'problems' => []]]);
    expect(School::db()->table('questions')->where('tenant_id', $this->school->tenant)->count())->toBe(0);
    $game = ($this->write)(GAME_ACTIVITY_FIVE)->assertCreated()->json('data.id');
    $shown = ($this->next)($game, 0);
    expect($shown)->toMatchArray(['total' => 5, 'title' => 'Preguntas de la clase'])->and($shown['question']['prompt']['stem'])->toBe('¿Cuál es la capital del Perú?')->and($shown['solution'])->toBeNull();
    $this->travel(4)->seconds();

    ($this->as)('ana');
    $q = $this->school->call('POST', "/live-games/$game/players")->assertDontSee('"correct"', false)->json('data.question');
    $this->school->call('POST', "/live-games/$game/answers", ['question' => $q['id'], 'response' => ['selected' => idOf($q['prompt']['options'], 'Lima')]])->assertNoContent();
    $this->school->call('GET', "/live-games/$game")->assertJsonPath('data.result.state', 'CORRECT');

    ($this->as)('docente');
    $kept = School::db()->table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')->where('q.tenant_id', $this->school->tenant)->get(['q.status', 'b.course_id', 't.title']);
    expect($kept)->toHaveCount(5)->and($kept->pluck('status')->unique()->all())->toBe(['DRAFT'])->and($kept->pluck('course_id')->unique()->all())->toBe([$this->course])->and($kept->pluck('title')->unique()->all())->toBe(['Partidas en vivo']);
    // En borrador no son una fuente para nadie más
    expect($this->school->call('GET', "/courses/{$this->course}/live-games")->json('data.topics'))->toBe([]);

    // Al día siguiente, las mismas: se juegan otra vez y no se guardan dos veces
    ($this->look)(GAME_ACTIVITY_FIVE)->assertJsonPath('data.ready', 5);
    expect(($this->next)(($this->write)(GAME_ACTIVITY_FIVE)->assertCreated()->json('data.id'), 0))->toMatchArray(['total' => 5]);
    expect(School::db()->table('questions')->where('tenant_id', $this->school->tenant)->count())->toBe(5);
});

it('entran veinte de golpe, junto a otras fuentes, y se avisa de lo que no se puede jugar', function (): void {
    $topic = ($this->topic)('Capitales');
    foreach (range(1, 15) as $n) {
        ($this->make)($topic, "del banco $n");
    }
    ($this->show)();
    $twenty = implode("\n\n", array_map(fn (int $n): string => "Pregunta $n\n* Sí\n- No", range(1, 20)));
    ($this->look)($twenty)->assertJsonPath('data.ready', 20);
    $game = ($this->write)($twenty, ['topics' => [$topic], 'count' => 15])->assertCreated()->json('data.id');
    expect(($this->next)($game, 0))->toMatchArray(['total' => 30]);

    $wrong = ($this->look)("Une\nPerú -> Lima\nChile -> Santiago\n\n¿Cuánto es 2 + 2?\n= 4\n\nExplica tu día\n\n¿Sin marcar?\n- Uno\n- Dos\n\n¿Bien?\n* Sí\n- No")->assertOk()->json('data');
    expect($wrong['ready'])->toBe(1)->and(array_column($wrong['problems'], 'line'))->toBe([1, 5, 8, 10])
        ->and($wrong['problems'][0]['message'])->toContain('no se puede jugar en vivo')->and($wrong['problems'][2]['message'])->toContain('Le faltan las opciones')->and($wrong['problems'][3]['message'])->toContain('asterisco');
    ($this->write)("¿Cuánto es 2 + 2?\n= 4")->assertConflict()->assertJsonPath('code', 'NO_QUESTIONS');
    ($this->write)('')->assertUnprocessable()->assertJsonValidationErrorFor('written');
    ($this->as)('ana');
    ($this->look)('Hola')->assertForbidden();
});
