<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['template_json' => json_encode(['off' => []])]);
    ($this->as)('admin');
    $this->id = $this->school->call('POST', '/courses', ['title' => 'Álgebra', 'mode' => 'SELF', 'category' => 'Matemática'])->json('data.id');
    $this->bank = $this->school->call('GET', "/courses/$this->id/bank")->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/$this->bank/topics", ['unit' => 'Números', 'title' => 'Capitales', 'before' => []])->json('topic_id');
    $this->make = fn (array $over = [], ?string $topic = null): string => $this->school->call('POST', "/banks/$this->bank/questions", question($topic ?? $this->topic, 'single', $over))->assertCreated()->json('data.id');
    $this->sections = fn (): array => array_column($this->school->call('GET', "/courses/$this->id")->json('data.sections'), 'id');
    $this->add = fn (int $section, array $item): string => collect($this->school->call('POST', "/courses/$this->id/items", ['section_id' => ($this->sections)()[$section], ...$item])->assertCreated()->json('data.sections.'.$section.'.items'))->last()['id'];
    $this->link = fn (int $section): string => ($this->add)($section, ['type' => 'LINK', 'title' => 'Lectura '.($section + 1), 'url' => 'https://ejemplo.test/reservado-'.($section + 1)]);
    /** Tres módulos: el segundo y el tercero, como se diga */
    $this->build = function (?string $second, ?string $third, bool $quiz = false, int $percent = 60): void {
        $this->school->call('PUT', "/courses/$this->id", ['modules' => 3])->assertOk();
        $this->read = array_map(fn (int $n): string => ($this->link)($n), [0, 1, 2]);
        $this->quiz = $quiz ? ($this->add)(0, ['type' => 'QUIZ', 'title' => 'Control', 'rule' => [], 'graded' => ['questions' => [['id' => ($this->make)(), 'points' => 2], ['id' => ($this->make)(), 'points' => 2]],
            'minutes' => null, 'attempts' => 5, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', 'weight' => 10]]) : null;
        [$a, $b, $c] = ($this->sections)();
        $this->school->call('PUT', "/courses/$this->id", ['gates' => [$a => ['with' => 'PREVIOUS', 'percent' => $percent], $b => ['with' => $second, 'percent' => 60], $c => ['with' => $third, 'percent' => 60]]])->assertOk();
        $this->school->call('POST', "/courses/$this->id/participants", ['student_ids' => [$this->ana]]);
        $this->school->call('POST', "/courses/$this->id/publish")->assertOk();
    };
    $this->seen = fn (): array => $this->school->call('GET', "/learn/courses/$this->id")->assertOk()->json('data.sections');
    $this->open = fn (string $item) => $this->school->call('GET', "/learn/courses/$this->id/items/$item");
    /** Rinde el control con tantos aciertos de dos */
    $this->sit = function (int $right): void {
        $a = $this->school->call('POST', "/learn/courses/$this->id/quizzes/$this->quiz/attempts")->assertSuccessful()->json('data');
        foreach ($a['questions'] as $n => $q) {
            $this->school->call('PUT', "/quiz-attempts/{$a['id']}/questions/{$q['id']}", ['response' => ['selected' => idOf($q['prompt']['options'], $n < $right ? 'Lima' : 'Cusco')]])->assertSuccessful();
        }
        $this->school->call('POST', "/quiz-attempts/{$a['id']}/finish")->assertSuccessful();
    };
});

it('un módulo se abre al aprobar el anterior, y reprobarlo no lo abre', function (): void {
    ($this->build)('PREVIOUS', null, quiz: true);
    ($this->as)('ana');
    $s = ($this->seen)();
    // El primero nunca espera a nadie; el tercero está abierto para todos
    expect($s[0]['module'])->toBe(['reason' => 'OPEN'])->and($s[1]['module'])->toBe(['reason' => 'PREVIOUS', 'item' => 'Unidad 1', 'percent' => 60])->and($s[2]['module'])->toBe(['reason' => 'OPEN']);
    ($this->open)($this->read[1])->assertStatus(423)->assertDontSee('reservado');
    ($this->open)($this->read[2])->assertOk();

    ($this->open)($this->read[0])->assertOk();
    ($this->sit)(1);
    ($this->open)($this->read[1])->assertStatus(423)->assertDontSee('reservado');
    ($this->sit)(2);
    ($this->open)($this->read[1])->assertOk();
    expect(($this->seen)()[0]['module'])->toBe(['reason' => 'DONE']);

    // Aprobado no se pierde, aunque después lleve algo más
    ($this->as)('admin');
    ($this->add)(0, ['type' => 'LINK', 'title' => 'Algo más', 'url' => 'https://ejemplo.test/mas']);
    $this->school->call('POST', "/courses/$this->id/publish")->assertOk();
    ($this->as)('ana');
    ($this->open)($this->read[1])->assertOk();
});

it('quien lo prueba gratis abre el siguiente aprobando el anterior, o lo compra', function (): void {
    ($this->build)('EARNED', null);
    $this->school->call('PUT', "/sales/offers/$this->id", ['price' => '100', 'listed' => true, 'free' => 1])->assertOk();
    // Quien ya tiene el curso no espera nada
    ($this->as)('ana');
    ($this->open)($this->read[1])->assertOk();

    ($this->as)('beto');
    $this->school->call('POST', "/catalog/$this->id/trial")->assertNoContent();
    $s = ($this->seen)();
    expect($s[1]['earn'])->toBe(['item' => 'Unidad 1', 'percent' => null])->and($s[1]['items'][0]['lock'])->toBe(['reason' => 'TRIAL'])->and($s[2]['earn'])->toBeNull();
    ($this->open)($this->read[1])->assertStatus(423)->assertDontSee('reservado');
    ($this->open)($this->read[0])->assertOk();
    ($this->open)($this->read[1])->assertOk();
    ($this->open)($this->read[2])->assertStatus(423)->assertDontSee('reservado');
});

it('cómo se abre cada módulo se copia con el curso y no admite otra cosa', function (): void {
    ($this->build)('PREVIOUS', 'EARNED', percent: 75);
    $copy = $this->school->call('POST', "/courses/$this->id/copy", ['title' => 'Copia'])->assertSuccessful()->json('data.id');
    $sections = $this->school->call('GET', "/courses/$copy")->json('data.sections');
    expect(array_column($sections, 'opens_with'))->toBe([null, 'PREVIOUS', 'EARNED'])->and($sections[0]['pass_percent'])->toBe(75);
    $this->school->call('PUT', "/courses/$this->id", ['gates' => [($this->sections)()[1] => ['with' => 'SIEMPRE', 'percent' => 101]]])->assertUnprocessable();
});

it('la práctica mezcla repasos de otros temas y dice con qué se queda', function (): void {
    ($this->build)(null, null);
    foreach (range(1, 9) as $_) {
        ($this->make)();
    }
    $other = $this->school->call('POST', "/banks/$this->bank/topics", ['unit' => 'Números', 'title' => 'Fracciones', 'before' => []])->json('topic_id');
    $first = ($this->make)(topic: $other);
    foreach (range(1, 4) as $_) {
        ($this->make)(topic: $other);
    }
    ($this->as)('ana');
    $start = fn (string $topic): array => $this->school->call('POST', '/practice/sessions', ['topic_id' => $topic, 'level' => 2])->assertOk()->json('data');
    $send = fn (array $p, array $q, string $text) => $this->school->call('POST', "/practice/sessions/{$p['id']}/questions/{$q['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($q['prompt']['options'], $text)]])->assertOk();
    $p = $start($other);
    expect($p['questions'])->toHaveCount(5)->and($p['summary'])->toBeNull();
    $send($p, $p['questions'][0], 'Cusco');
    $send($p, $p['questions'][0], 'Puno');
    foreach (array_slice($p['questions'], 1) as $q) {
        $send($p, $q, 'Lima');
    }
    $summary = $this->school->call('GET', "/practice/sessions/{$p['id']}")->json('data.summary');
    expect($summary['mastered'])->toBe([['topic' => 'Fracciones', 'level' => 2]])->and($summary['review'])->toHaveCount(1)->and($summary['review'][0]['on'])->toBe(now('America/Lima')->addDay()->toDateString());

    // De siete, tres son de lo que ya practicó, y empieza por el tema de hoy
    $topics = array_column(array_column($start($this->topic)['questions'], 'topic'), 'title');
    expect($topics)->toHaveCount(7)->and(array_count_values($topics))->toBe(['Capitales' => 4, 'Fracciones' => 3])->and($topics[0])->toBe('Capitales');
});

it('corregir un error suma puntos una sola vez', function (): void {
    ($this->build)(null, null);
    ($this->make)();
    ($this->as)('ana');
    $send = fn (array $p, string $text) => $this->school->call('POST', "/practice/sessions/{$p['id']}/questions/{$p['questions'][0]['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($p['questions'][0]['prompt']['options'], $text)]])->assertOk();
    foreach ([1, 2] as $_) {
        $p = $this->school->call('POST', '/practice/sessions', ['topic_id' => $this->topic, 'level' => 2])->json('data');
        $send($p, 'Cusco');
        $send($p, 'Puno');
        foreach ([1, 2] as $__) {
            $send($this->school->call('POST', '/practice/errors/sessions')->assertOk()->json('data'), 'Lima');
        }
        // Diez por dominar el nivel y cinco por el error
        $this->school->call('GET', '/rewards')->assertJsonPath('data.points', 15);
    }
});

it('la prueba de nivel propone, no dice cuáles acertó y no se repite en una semana', function (): void {
    ($this->build)(null, null);
    foreach ([1, 2, 3, 4] as $level) {
        ($this->make)(['level' => $level]);
    }
    $this->school->call('PUT', "/sales/offers/$this->id", ['price' => '100', 'listed' => true, 'free' => 0])->assertOk();
    $about = '/catalog/level?category='.rawurlencode('Matemática');
    ($this->as)('beto');
    $this->school->call('GET', $about)->assertOk()->assertJsonPath('data.ready', false);
    $this->school->call('POST', '/catalog/level', ['category' => 'Matemática'])->assertConflict();
    $this->school->call('GET', '/catalog/level?category=Otra')->assertNotFound();
    ($this->as)('admin');
    ($this->make)(['level' => 5]);

    ($this->as)('beto');
    $this->school->call('GET', $about)->assertJsonPath('data', ['ready' => true, 'last' => null, 'again_on' => null]);
    $test = $this->school->call('POST', '/catalog/level', ['category' => 'Matemática'])->assertOk()->assertJsonPath('data.total', 5)->json('data');
    $path = "/catalog/level/{$test['id']}/questions";
    $answer = fn (array $test, string $text) => $this->school->call('POST', "$path/{$test['question']['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($test['question']['prompt']['options'], $text)]]);
    // Otra persona no la responde
    ($this->as)('ana');
    $answer($test, 'Lima')->assertNotFound();
    ($this->as)('beto');
    foreach (['Lima', 'Lima', 'Lima', 'Cusco'] as $n => $text) {
        $next = $answer($test, $text)->assertOk()->assertJsonPath('data.answered', $n + 1)->assertJsonPath('data.result', null)->assertDontSee(EXPLANATION)->assertDontSee('CORRECT')->assertDontSee('WRONG');
        $test = $next->json('data');
    }
    // Volver a entrar sigue la misma
    $this->school->call('POST', '/catalog/level', ['category' => 'Matemática'])->assertJsonPath('data.id', $test['id'])->assertJsonPath('data.answered', 4);
    $answer($test, 'Puno')->assertJsonPath('data.result', ['right' => 3, 'difficulty' => 'MIDDLE'])->assertJsonPath('data.question', null);
    $this->school->call('GET', $about)->assertJsonPath('data.last.difficulty', 'MIDDLE');
    $this->school->call('POST', '/catalog/level', ['category' => 'Matemática'])->assertConflict()->assertJsonPath('code', 'TOO_SOON');
    // No es práctica: ni puntos, ni errores
    $this->school->call('GET', '/rewards')->assertJsonPath('data.points', 0);
    $this->school->call('GET', '/practice/history')->assertJsonPath('data', []);
});

it('la tabla de posiciones la enciende el docente, muestra a los de alrededor y nunca al último', function (): void {
    ($this->build)(null, null);
    $people = [$this->ana, $this->beto];
    foreach (range(3, 8) as $n) {
        $people[] = $this->school->person(email: "p$n@ejemplo.test");
    }
    $this->school->call('POST', "/courses/$this->id/participants", ['student_ids' => $people])->assertOk();
    // Ana 80, Beto 70, … p8 10
    foreach ($people as $n => $who) {
        School::db()->table('reward_points')->insert(['tenant_id' => $this->school->tenant, 'user_id' => $who, 'source' => 'CHALLENGE', 'source_key' => (string) Str::uuid(), 'points' => 80 - 10 * $n]);
    }
    $table = fn () => $this->school->call('GET', "/rewards/ranking?course=$this->id");
    ($this->as)('ana');
    $table()->assertOk()->assertJsonPath('data', null);
    ($this->as)('admin');
    $this->school->call('PUT', "/courses/$this->id", ['has_ranking' => true])->assertOk();
    ($this->as)('ana');
    expect(array_column($table()->json('data.rows'), 'points'))->toBe([80, 70, 60]);
    ($this->as)('p7');
    $rows = $table()->json('data.rows');
    expect(array_column($rows, 'points'))->toBe([40, 30, 20])->and($rows[2])->toMatchArray(['place' => 7, 'me' => true]);
    // A quien va al final no se le dice
    ($this->as)('p8');
    expect($table()->json('data.rows.2'))->toMatchArray(['place' => null, 'me' => true, 'points' => 10]);
    // Entre niños no hay tabla
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'PRIMARY']);
    $table()->assertJsonPath('data', null);
});

it('en primaria el alumno no ve precios ni compra', function (): void {
    ($this->build)(null, null);
    $this->school->call('PUT', "/sales/offers/$this->id", ['price' => '100', 'listed' => true, 'free' => 1])->assertOk();
    ($this->as)('beto');
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'PRIMARY']);
    $this->school->call('GET', '/catalog')->assertNotFound();
    $this->school->call('POST', "/catalog/$this->id")->assertNotFound();
    $this->school->call('GET', '/catalog/level?category='.rawurlencode('Matemática'))->assertNotFound();
});
