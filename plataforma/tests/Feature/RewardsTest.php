<?php

declare(strict_types=1);

use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    School::$audio = $this->school->file($this->teacher);
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Geografía', 'title' => 'Capitales', 'before' => []])->assertCreated()->json('topic_id');
    $this->school->call('PUT', "/topics/{$this->topic}/practice", ['open' => true])->assertOk();
    $this->make = fn (int $times = 1, array $over = [], ?string $topic = null, ?string $bank = null): array => array_map(
        fn (): string => $this->school->call('POST', '/banks/'.($bank ?? $this->bank).'/questions', question($topic ?? $this->topic, 'single', $over))->assertCreated()->json('data.id'), range(1, $times));
    $this->data = fn (array $over = []): array => [
        'title' => 'Capitales sin fallar', 'description' => 'Tres capitales.', 'topic_ids' => [$this->topic], 'level' => 2, 'questions' => 3, 'goal' => 60, 'minutes' => null, 'points' => 50,
        'badge' => ['name' => 'Viajera', 'drawing' => 'globe', 'color' => 2], ...$over,
    ];
    /** Crea un reto y lo publica */
    $this->challenge = function (array $over = []): string {
        $list = $this->school->call('POST', '/challenges', ($this->data)($over))->assertCreated()->json('data.challenges');
        $id = array_values(array_filter($list, fn (array $c): bool => $c['status'] === 'DRAFT'))[0]['id'];
        $this->school->call('POST', "/challenges/$id/publish", ['on' => true])->assertOk();

        return $id;
    };
    $this->mine = fn (): array => $this->school->call('GET', '/rewards')->assertOk()->json('data');
    $this->begin = fn (string $id): TestResponse => $this->school->call('POST', "/challenges/$id/attempts");
    $this->send = fn (string $attempt, array $q, string $text, ?string $key = null): TestResponse => $this->school->call('POST', "/challenge-attempts/$attempt/questions/{$q['id']}", ['key' => $key ?? (string) Str::uuid(), 'response' => ['selected' => idOf($q['prompt']['options'], $text)]]);
    /** Responde todo el intento, con tantos aciertos */
    $this->play = function (string $id, int $right): TestResponse {
        $a = ($this->begin)($id)->assertOk()->json('data');
        foreach ($a['questions'] as $i => $q) {
            $last = ($this->send)($a['id'], $q, $i < $right ? 'Lima' : 'Puno')->assertOk();
        }

        return $last;
    };
    $this->badge = fn (array $over = []): array => ['name' => 'Constante', 'description' => '', 'drawing' => 'star', 'color' => 1, 'rule' => 'LEVELS', 'goal' => 1, 'course_id' => null, 'active' => true, ...$over];
    /** Un curso publicado con Ana y lo que se le ponga */
    $this->course = function (Closure $fill): string {
        $id = $this->school->call('POST', '/courses', ['title' => 'Historia'])->json('data.id');
        $this->school->call('POST', "/courses/$id/participants", ['student_ids' => [$this->ana]]);
        $fill($id, $this->school->call('GET', "/courses/$id")->json('data.sections.0.id'));
        $this->school->call('POST', "/courses/$id/publish")->assertOk();

        return $id;
    };
});

it('un reto ganado tres veces paga una sola vez', function (): void {
    ($this->make)(3);
    $id = ($this->challenge)();
    ($this->as)('ana');
    expect(($this->mine)()['challenges'][0])->toMatchArray(['id' => $id, 'state' => 'NEW', 'topics' => ['Capitales'], 'questions' => 3, 'goal' => 60, 'points' => 50, 'won' => false]);

    ($this->play)($id, 1)->assertJsonPath('data.finished', true)->assertJsonPath('data.prize', false);
    expect(($this->mine)())->toMatchArray(['points' => 0])->and(($this->mine)()['challenges'][0])->toMatchArray(['state' => 'TRIED', 'best' => 33.33]);
    foreach ([true, false, false] as $prize) {
        ($this->play)($id, 2)->assertJsonPath('data.prize', $prize);
    }
    expect(($this->mine)())->toMatchArray(['points' => 50])->and(($this->mine)()['challenges'][0])->toMatchArray(['state' => 'WON', 'best' => 66.67]);
    // La insignia de un reto se ve en su reto, no entre las que se ganan solas
    expect(($this->mine)()['badges'])->toBe([])->and(School::db()->table('notifications')->where('user_id', $this->ana)->count())->toBe(0);
});

it('en un reto no hay pista ni segunda oportunidad, y no cambia lo que domina ni sus errores', function (): void {
    ($this->make)(3);
    $id = ($this->challenge)();
    ($this->as)('ana');
    $a = ($this->begin)($id)->assertDontSee(EXPLANATION)->assertDontSee(HINT)->json('data');
    expect(($this->begin)($id)->json('data.id'))->toBe($a['id'])->and($a['seconds_left'])->toBeNull()->and($a['questions'])->toHaveCount(3);
    ($this->send)($a['id'], $a['questions'][0], 'Cusco')->assertJsonPath('data.result.state', 'WRONG')->assertJsonPath('data.result.explanation', EXPLANATION)->assertJsonPath('data.finished', false);
    ($this->send)($a['id'], $a['questions'][0], 'Lima')->assertConflict();
    expect(($this->mine)()['challenges'][0])->toMatchArray(['state' => 'OPEN']);
    $map = $this->school->call('GET', '/practice')->json('data');
    expect($map)->toMatchArray(['errors' => 0, 'today' => 0])->and($map['topics'][0]['state'])->toBe('NONE');

    // Terminar antes cuenta lo que faltaba como fallado, y no muestra esas preguntas
    $this->school->call('POST', "/challenge-attempts/{$a['id']}/finish")->assertJsonPath('data.finished', true)->assertJsonPath('data.percent', 0)->assertJsonPath('data.total', 3)->assertJsonCount(1, 'data.questions');
    $this->school->call('POST', "/challenge-attempts/{$a['id']}/finish")->assertOk()->assertJsonPath('data.prize', false);
});

it('el reloj es del servidor: hasta 15 segundos tarde se acepta, después vale lo respondido a tiempo', function (): void {
    ($this->make)(3);
    $id = ($this->challenge)(['minutes' => 2]);
    $this->travelTo(now()->startOfSecond());
    ($this->as)('ana');
    $a = ($this->begin)($id)->json('data');
    expect($a['seconds_left'])->toBe(120);
    ($this->send)($a['id'], $a['questions'][0], 'Lima');
    $this->travel(134)->seconds();
    ($this->send)($a['id'], $a['questions'][1], 'Lima')->assertOk();
    $this->travel(2)->seconds();
    ($this->send)($a['id'], $a['questions'][2], 'Lima')->assertConflict();
    $this->school->call('GET', "/challenge-attempts/{$a['id']}")->assertJsonPath('data.finished', true)->assertJsonPath('data.reason', 'TIME')->assertJsonPath('data.right', 2)->assertJsonPath('data.won', true);
    expect(($this->mine)()['points'])->toBe(50);
});

it('repetir la última respuesta no paga dos veces y sigue diciendo que terminó', function (): void {
    ($this->make)(3);
    $id = ($this->challenge)();
    ($this->as)('ana');
    $a = ($this->begin)($id)->json('data');
    ($this->send)($a['id'], $a['questions'][0], 'Lima');
    ($this->send)($a['id'], $a['questions'][1], 'Lima');
    $key = (string) Str::uuid();
    ($this->send)($a['id'], $a['questions'][2], 'Lima', $key)->assertJsonPath('data.prize', true);
    ($this->send)($a['id'], $a['questions'][2], 'Lima', $key)->assertOk()->assertJsonPath('data.finished', true)->assertJsonPath('data.prize', false);
    expect(($this->mine)()['points'])->toBe(50);
});

it('no se publica sin preguntas suficientes y dice cuántas hay', function (): void {
    ($this->make)(2);
    $id = $this->school->call('POST', '/challenges', ($this->data)())->assertCreated()->assertJsonPath('data.challenges.0.enough', false)->json('data.challenges.0.id');
    $this->school->call('POST', "/challenges/$id/publish", ['on' => true])->assertJsonValidationErrors(['publish' => 'Solo hay 2 preguntas']);
    ($this->make)(1);
    $this->school->call('POST', "/challenges/$id/publish", ['on' => true])->assertOk()->assertJsonPath('data.challenges.0.status', 'PUBLISHED');
    $this->school->call('PUT', "/challenges/$id", ($this->data)(['questions' => 5]))->assertJsonValidationErrors('questions');
    foreach (['title' => '', 'topic_ids' => [], 'questions' => 2, 'goal' => 5, 'minutes' => 61, 'points' => 501, 'badge' => ['name' => 'x', 'drawing' => 'dragón', 'color' => 1]] as $field => $value) {
        $this->school->call('POST', '/challenges', ($this->data)([$field => $value]))->assertUnprocessable();
    }

    // Una pregunta que se retira después lo oculta a quien no lo empezó
    ($this->as)('ana');
    expect(($this->mine)()['challenges'])->toHaveCount(1);
    ($this->as)('docente');
    $this->school->call('DELETE', '/questions/'.School::db()->table('questions')->where('tenant_id', $this->school->tenant)->value('id'))->assertNoContent();
    ($this->as)('ana');
    expect(($this->mine)()['challenges'])->toBe([]);
    ($this->begin)($id)->assertConflict();
});

it('un reto con temas de un curso solo lo ve quien está en ese curso', function (): void {
    $this->course = ($this->course)(fn () => null);
    $bank = $this->school->call('GET', "/courses/{$this->course}/bank")->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'U', 'title' => 'Incas', 'before' => []])->json('topic_id');
    ($this->make)(3, topic: $topic, bank: $bank);
    $id = ($this->challenge)(['topic_ids' => [$topic]]);
    ($this->as)('beto');
    expect(($this->mine)()['challenges'])->toBe([]);
    ($this->begin)($id)->assertConflict();
    ($this->as)('ana');
    expect(($this->mine)()['challenges'])->toHaveCount(1);
    ($this->as)('otro');
    $this->school->call('POST', '/challenges', ($this->data)(['topic_ids' => [$topic]]))->assertJsonValidationErrors('topic_ids');
});

it('solo su autor o el administrador cambia un reto, y quitarlo conserva lo ganado', function (): void {
    ($this->make)(3);
    $id = ($this->challenge)();
    ($this->as)('ana');
    ($this->play)($id, 3);
    foreach ([['GET', '/rewards/manage'], ['DELETE', "/challenges/$id"], ['POST', '/badges']] as [$method, $path]) {
        $this->school->call($method, $path)->assertForbidden();
    }
    ($this->as)('otro');
    $this->school->call('GET', '/rewards/manage')->assertJsonPath('data.challenges.0.mine', false)->assertJsonPath('data.challenges.0.won', 1);
    $this->school->call('PUT', "/challenges/$id", ($this->data)())->assertForbidden();
    $this->school->call('DELETE', "/challenges/$id")->assertForbidden();
    ($this->as)('admin');
    $this->school->call('PUT', "/challenges/$id", ($this->data)(['title' => 'Otro nombre']))->assertOk()->assertJsonPath('data.challenges.0.title', 'Otro nombre');
    $this->school->call('DELETE', "/challenges/$id")->assertOk()->assertJsonPath('data.challenges', []);
    ($this->as)('ana');
    expect(($this->mine)())->toMatchArray(['points' => 50]);
    ($this->begin)($id)->assertNotFound();
});

it('nadie ve ni responde el intento de otro', function (): void {
    ($this->make)(3);
    $id = ($this->challenge)();
    ($this->as)('ana');
    $a = ($this->begin)($id)->json('data');
    ($this->as)('beto');
    $this->school->call('GET', "/challenge-attempts/{$a['id']}")->assertNotFound();
    ($this->send)($a['id'], $a['questions'][0], 'Lima')->assertNotFound();
    $this->school->call('POST', "/challenge-attempts/{$a['id']}/finish")->assertNotFound();
});

it('dominar un nivel suma 10 puntos una sola vez, da su insignia y avisa', function (): void {
    ($this->make)(5);
    ($this->as)('admin');
    $this->school->call('POST', '/badges', ($this->badge)())->assertCreated();
    ($this->as)('ana');
    expect(($this->mine)()['badges'][0])->toMatchArray(['name' => 'Constante', 'value' => 0, 'goal' => 1, 'earned_at' => null]);
    $practice = function (string ...$texts): void {
        $p = $this->school->call('POST', '/practice/sessions', ['topic_id' => $this->topic, 'level' => 2])->json('data');
        foreach ($p['questions'] as $i => $q) {
            foreach (($texts[$i] ?? 'Lima') === 'Lima' ? ['Lima'] : ['Cusco', 'Puno'] as $text) {
                $this->school->call('POST', "/practice/sessions/{$p['id']}/questions/{$q['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($q['prompt']['options'], $text)]])->assertOk();
            }
        }
    };
    $practice();
    expect(($this->mine)())->toMatchArray(['points' => 10])->and(($this->mine)()['badges'][0]['earned_at'])->not->toBeNull();
    // Fallar después no los quita, y volver a dominarlo no los paga de nuevo
    $practice('Puno');
    expect(($this->mine)()['points'])->toBe(10);
    expect(School::db()->table('notifications')->where('user_id', $this->ana)->pluck('template_code')->all())->toBe(['BADGE']);
});

it('una insignia de un curso se entrega por tareas, foro y por terminarlo, también a quien ya cumplía', function (): void {
    $id = ($this->course)(function (string $course, string $section): void {
        $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'FORUM', 'title' => 'Foro', 'rule' => [], 'shared' => ['text' => 'Opina', 'attach' => true]])->assertCreated();
    });
    $forum = $this->school->call('GET', "/courses/$id")->json('data.sections.0.items.0.id');
    ($this->as)('ana');
    $this->school->call('POST', "/courses/$id/forum/$forum", ['title' => 'Hola', 'body' => 'Opino esto.', 'key' => (string) Str::uuid(), 'file_ids' => []])->assertSuccessful();

    ($this->as)('docente');
    foreach ([['Voz', 'FORUM'], ['Meta', 'COURSES'], ['Entrega', 'TASKS']] as [$name, $rule]) {
        $this->school->call('POST', '/badges', ($this->badge)(['name' => $name, 'rule' => $rule, 'course_id' => $id]))->assertCreated();
    }
    $this->school->call('POST', '/badges', ($this->badge)(['course_id' => $id]))->assertJsonValidationErrors('course_id');
    $this->school->call('POST', '/badges', ($this->badge)(['rule' => 'GRADE', 'goal' => 101, 'course_id' => $id]))->assertJsonValidationErrors('goal');
    // De toda la institución, solo el administrador
    $this->school->call('POST', '/badges', ($this->badge)())->assertForbidden();
    ($this->as)('otro');
    $this->school->call('GET', '/rewards/manage')->assertJsonPath('data.badges', []);
    $this->school->call('POST', '/badges', ($this->badge)(['rule' => 'FORUM', 'course_id' => $id]))->assertForbidden();

    ($this->as)('ana');
    $badges = array_column(($this->mine)()['badges'], null, 'name');
    expect($badges['Voz']['earned_at'])->not->toBeNull()->and($badges['Meta']['earned_at'])->not->toBeNull()->and($badges['Entrega'])->toMatchArray(['value' => 0, 'earned_at' => null, 'course' => 'Historia']);
    ($this->as)('beto');
    expect(($this->mine)()['badges'])->toBe([]);

    // Quitarla la conserva quien la ganó, y ya nadie más la ve
    ($this->as)('docente');
    $this->school->call('DELETE', "/badges/{$badges['Voz']['id']}")->assertOk();
    $this->school->call('DELETE', "/badges/{$badges['Entrega']['id']}")->assertOk();
    ($this->as)('ana');
    expect(array_column(($this->mine)()['badges'], 'name'))->toBe(['Voz', 'Meta']);
});

it('la nota de un cuestionario da su insignia apenas se corrige', function (): void {
    [$q] = ($this->make)();
    ($this->course)(function (string $course, string $section) use ($q): void {
        $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'QUIZ', 'title' => 'Examen', 'rule' => [], 'graded' => [
            'questions' => [['id' => $q, 'points' => 2]], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END']])->assertCreated();
        $this->courseId = $course;
    });
    $item = $this->school->call('GET', "/courses/{$this->courseId}")->json('data.sections.0.items.0.id');
    ($this->as)('admin');
    $this->school->call('POST', '/badges', ($this->badge)(['rule' => 'GRADE', 'goal' => 90]))->assertCreated();
    ($this->as)('ana');
    $a = $this->school->call('POST', "/learn/courses/{$this->courseId}/quizzes/$item/attempts")->assertSuccessful()->json('data');
    $this->school->call('PUT', "/quiz-attempts/{$a['id']}/questions/{$a['questions'][0]['id']}", ['response' => ['selected' => idOf($a['questions'][0]['prompt']['options'], 'Lima')]])->assertOk();
    $this->school->call('POST', "/quiz-attempts/{$a['id']}/finish")->assertSuccessful();
    expect(($this->mine)()['badges'][0])->toMatchArray(['value' => 90])->and(($this->mine)()['badges'][0]['earned_at'])->not->toBeNull();
});

it('una insignia en pausa no se entrega hasta activarla', function (): void {
    ($this->make)(2);
    ($this->as)('admin');
    $id = $this->school->call('POST', '/badges', ($this->badge)(['active' => false]))->assertCreated()->json('data.badges.0.id');
    ($this->as)('ana');
    expect(($this->mine)()['badges'])->toBe([]);
    School::db()->table('reward_points')->insert(['tenant_id' => $this->school->tenant, 'user_id' => $this->ana, 'source' => 'LEVEL', 'source_key' => 'x:1', 'points' => 10]);
    ($this->as)('admin');
    $this->school->call('PUT', "/badges/$id", ($this->badge)())->assertOk()->assertJsonPath('data.badges.0.won', 1);
});

it('el historial muestra las últimas prácticas que respondió', function (): void {
    ($this->make)(2);
    ($this->as)('ana');
    $p = $this->school->call('POST', '/practice/sessions', ['topic_id' => $this->topic, 'level' => 2])->json('data');
    expect($this->school->call('GET', '/practice/history')->assertOk()->json('data'))->toBe([]);
    $this->school->call('POST', "/practice/sessions/{$p['id']}/questions/{$p['questions'][0]['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($p['questions'][0]['prompt']['options'], 'Lima')]]);
    expect($this->school->call('GET', '/practice/history')->json('data.0'))->toMatchArray(['id' => $p['id'], 'topic_id' => $this->topic, 'topic' => 'Capitales', 'level' => 2, 'finished' => false, 'right' => 1, 'total' => 2]);
    ($this->as)('beto');
    expect($this->school->call('GET', '/practice/history')->json('data'))->toBe([]);
});

it('dice cuántas preguntas quedan fuera de los retos por no tener nivel', function (): void {
    ($this->make)(2);
    ($this->make)(3, ['level' => null]);
    ($this->make)(1, ['level' => null, 'exam_only' => true]);
    $this->school->call('GET', '/rewards/manage')->assertOk()->assertJsonPath('data.without_level', 3);
    $course = $this->school->call('POST', '/courses', ['title' => 'Historia'])->json('data.id');
    $this->school->call('GET', "/courses/$course/practice-topics")->assertJsonPath('without_level', 3)->assertJsonPath('data.0.levels', [2]);
});
