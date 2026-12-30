<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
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
    $this->table = fn (string $name) => School::db()->table($name)->where('tenant_id', $this->school->tenant);
    $this->tree = fn (): array => array_column($this->school->call('GET', '/bank')->json('data.topics'), 'all', 'path');
    $this->category = fn (string $title, ?string $parent = null): string => $this->school->call('POST', "/banks/{$this->bank}/topics", ['title' => $title, 'parent' => $parent])->assertCreated()->json('topic_id');
    $this->make = fn (?string $topic, array $over = [], string $kind = 'single'): string => $this->school->call('POST', "/banks/{$this->bank}/questions", question($topic, $kind, $over))->assertCreated()->json('data.id');
    /** Diez categorías dentro de «Matemática», con diez preguntas cada una. */
    $this->moodle = function (array $more = []): array {
        $xml = '';
        foreach (range(1, 10) as $c) {
            $xml .= "<question type=\"category\"><category><text>\$course\$/top/Matemática/Bloque $c</text></category></question>";
            foreach (range(1, 10) as $q) {
                $xml .= "<question type=\"numerical\"><name><text>N</text></name><questiontext format=\"html\"><text>¿Cuánto es $c por $q?</text></questiontext><answer fraction=\"100\"><text>".$c * $q.'</text></answer></question>';
            }
        }

        return $this->school->call('POST', "/banks/{$this->bank}/import", ['file' => UploadedFile::fake()->createWithContent('Mi banco.xml', "<?xml version=\"1.0\" encoding=\"UTF-8\"?><quiz>$xml</quiz>"), ...$more])->assertOk()->json('data');
    };
    $this->quiz = function (array $graded): array {
        $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
        $data = $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'QUIZ', 'title' => 'Parcial',
            'graded' => ['questions' => [], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', ...$graded]]);
        $data->assertCreated();
        $this->school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$this->ana, $this->beto]]);
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

        return [$course['id'], $data->json('data.sections.0.items.0.id')];
    };
    $this->start = fn (array $at): array => $this->school->call('POST', "/learn/courses/{$at[0]}/quizzes/{$at[1]}/attempts")->assertOk()->json('data');
});

it('cien preguntas de Moodle en diez categorías quedan listas para armar un examen con una sola fila', function (): void {
    $seen = ($this->moodle)();
    expect($seen['new_topics'])->toHaveCount(10)->and($seen['new_topics'][0])->toBe('Matemática › Bloque 1');
    $done = ($this->moodle)(['save' => '1', 'publish' => '1']);
    expect($done['ready'])->toHaveCount(100)->and($done['errors'])->toBe([])->and($done['published'])->toBeTrue()
        ->and(($this->tree)())->toMatchArray(['Matemática' => 100, 'Matemática › Bloque 1' => 10])->and(($this->table)('questions')->pluck('status')->unique()->all())->toBe(['PUBLISHED'])
        ->and(($this->table)('audit_events')->where('action', 'question.published')->count())->toBe(100);

    $maths = collect($this->school->call('GET', '/bank')->json('data.topics'))->firstWhere('title', 'Matemática')['id'];
    $at = ($this->quiz)(['picks' => [['topic' => $maths, 'level' => null, 'count' => 20, 'points' => 1]]]);
    $got = [];
    foreach (['ana', 'beto'] as $who) {
        ($this->as)($who);
        $versions = School::db()->table('submission_items')->where('submission_id', ($this->start)($at)['id'])->pluck('question_version_id');
        $got[$who] = $versions->sort()->values()->all();
        $by = School::db()->table('question_versions as v')->join('questions as q', 'q.id', '=', 'v.question_id')->whereIn('v.id', $versions)->pluck('q.skill_id')->countBy();
        // Veinte entre diez categorías: dos de cada una
        expect($by)->toHaveCount(10)->and($by->unique()->values()->all())->toBe([2]);
    }
    expect($got['ana'])->not->toBe($got['beto']);
});

it('sin las que tiene dentro, solo cuenta las propias; y un pedido amplio no le quita a otro más estrecho', function (): void {
    $mother = ($this->category)('Física');
    $child = ($this->category)('Ondas', $mother);
    foreach (range(1, 2) as $i) {
        ($this->make)($child);
    }
    ($this->make)($mother);
    $pick = fn (string $topic, int $count, array $more = []): array => ['topic' => $topic, 'level' => null, 'count' => $count, 'points' => 1, ...$more];
    $at = ($this->quiz)(['picks' => [$pick($mother, 1), $pick($child, 2)]]);
    ($this->as)('ana');
    expect(($this->start)($at)['questions'])->toHaveCount(3);
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Otro'])->json('data');
    $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'QUIZ', 'title' => 'P',
        'graded' => ['questions' => [], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', 'picks' => [$pick($mother, 2, ['subs' => false])]]])
        ->assertCreated()->assertJsonPath('data.sections.0.items.0.graded.picks.0.subs', false);
    expect($this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk()->json('data.problem'))->toContain('quedan 1');
});

it('a una categoría elegida van todas y no se crea ninguna; las del archivo se renombran o se mandan a otra', function (): void {
    $mine = ($this->category)('Mis preguntas');
    expect(($this->moodle)(['save' => '1', 'topic' => $mine])['new_topics'])->toBe([])->and(($this->tree)())->toBe(['Mis preguntas' => 100]);

    $places = json_encode(['Matemática › Bloque 1' => ['title' => 'Sumas'], 'Matemática › Bloque 2' => ['topic' => $mine]]);
    ($this->moodle)(['save' => '1', 'repeated' => 'keep', 'places' => $places]);
    expect(($this->tree)())->toMatchArray(['Mis preguntas' => 110, 'Matemática' => 90, 'Matemática › Sumas' => 10, 'Matemática › Bloque 3' => 10])->not->toHaveKey('Matemática › Bloque 1')->not->toHaveKey('Matemática › Bloque 2');
    $this->school->call('POST', "/banks/{$this->bank}/import", ['text' => "¿Sí?\n* Sí\n- No", 'save' => '1', 'topic' => (string) Str::uuid()])->assertJsonValidationErrorFor('topic');
});

it('una importación se deshace entera, y la pregunta que ya se usó se queda con su categoría', function (): void {
    $own = ($this->category)('Matemática');
    ($this->make)($own);
    $import = ($this->moodle)(['save' => '1', 'publish' => '1'])['import'];
    $this->school->call('GET', '/bank')->assertJsonPath('data.imports.0', fn (array $i): bool => $i['id'] === $import && $i['name'] === 'Mi banco.xml' && $i['questions'] === 100);
    // Otra persona no la deshace
    $this->school->person('TEACHER', 'otra@ejemplo.test');
    ($this->as)('otra');
    $this->school->call('DELETE', "/banks/{$this->bank}/imports/$import")->assertNotFound();
    ($this->as)('docente');
    $this->school->call('DELETE', "/banks/{$this->bank}/imports/$import")->assertOk()->assertJsonPath('data', ['gone' => 100, 'kept' => 0, 'stayed' => []]);
    expect(($this->tree)())->toBe(['Matemática' => 1])->and(($this->table)('question_versions')->count())->toBe(1)->and(($this->table)('question_imports')->count())->toBe(0);

    $import = ($this->moodle)(['save' => '1', 'publish' => '1'])['import'];
    $used = $this->school->call('GET', "/banks/{$this->bank}/questions?q=".urlencode('3 por 7'))->json('data.0.id');
    ($this->quiz)(['questions' => [['id' => $used, 'points' => 1]]]);
    $this->school->call('DELETE', "/banks/{$this->bank}/imports/$import")->assertJsonPath('data', ['gone' => 99, 'kept' => 1, 'stayed' => [['stem' => '¿Cuánto es 3 por 7?', 'where' => ['«Parcial» de «Curso»']]]]);
    expect(($this->tree)())->toBe(['Matemática' => 2, 'Matemática › Bloque 3' => 1]);
    // Fuera de ahí, lo publicado sigue sin poder borrarse
    expect(fn () => School::db()->table('question_versions')->where('question_id', $used)->delete())->toThrow('VERSION_FROZEN');
});

it('publica, mueve, pone nivel y quita todas las del filtro de una vez, y dice las que se quedan', function (): void {
    ($this->moodle)(['save' => '1']);
    $several = fn (string $do, array $more = []) => $this->school->call('POST', "/banks/{$this->bank}/questions/several", ['do' => $do, ...$more]);
    $this->school->call('GET', "/banks/{$this->bank}/questions")->assertJsonPath('meta.drafts', 100)->assertJsonPath('meta.total', 100);
    $topics = collect($this->school->call('GET', '/bank')->json('data.topics'))->pluck('id', 'title');
    $several('publish', ['topic' => $topics['Bloque 1']])->assertOk()->assertJsonPath('data', ['done' => 10, 'not_mine' => 0, 'in_use' => 0, 'stayed' => []]);
    $several('publish')->assertJsonPath('data.done', 90);
    $several('level', ['topic' => $topics['Bloque 2'], 'to_level' => 3])->assertJsonPath('data.done', 10);
    $this->school->call('GET', "/banks/{$this->bank}/questions?level=0")->assertJsonPath('meta.total', 90);
    $several('move', ['topic' => $topics['Bloque 2'], 'topic_id' => $topics['Bloque 1']])->assertJsonPath('data.done', 10);
    $several('move')->assertJsonValidationErrorFor('topic_id');
    expect(($this->tree)())->toMatchArray(['Matemática › Bloque 1' => 20, 'Matemática › Bloque 2' => 0]);

    ['id' => $one, 'stem' => $stem] = $this->school->call('GET', "/banks/{$this->bank}/questions?topic={$topics['Bloque 5']}")->json('data.0');
    ($this->quiz)(['questions' => [['id' => $one, 'points' => 1]]]);
    $several('remove', ['topic' => $topics['Bloque 5']])->assertJsonPath('data', ['done' => 9, 'not_mine' => 0, 'in_use' => 1, 'stayed' => [['stem' => $stem, 'where' => ['«Parcial» de «Curso»']]]]);
    // Las de otra persona, en el banco general, no se tocan
    $this->school->person('TEACHER', 'otra@ejemplo.test');
    ($this->as)('otra');
    $several('remove')->assertJsonPath('data.done', 0)->assertJsonPath('data.not_mine', 91);
});

it('una categoría va dentro de otra sin círculos, y al quitarla se dice a dónde pasa lo que tiene', function (): void {
    $a = ($this->category)('Matemática');
    $b = ($this->category)('Álgebra', $a);
    $c = ($this->category)('Ecuaciones', $b);
    ($this->make)($c);
    $question = ($this->make)($b);
    expect(($this->tree)())->toBe(['Matemática' => 2, 'Matemática › Álgebra' => 2, 'Matemática › Álgebra › Ecuaciones' => 1]);
    $this->school->call('PUT', "/topics/$a", ['title' => 'Matemática', 'parent' => $c])->assertJsonValidationErrorFor('parent');
    $this->school->call('PUT', "/topics/$a", ['title' => 'Mate', 'parent' => null])->assertOk();
    // Toda la rama lleva el nombre de la primera
    expect(($this->table)('skills')->pluck('unit_title')->unique()->all())->toBe(['Mate']);
    $this->school->call('POST', "/banks/{$this->bank}/topics", ['title' => 'Álgebra', 'parent' => $a])->assertJsonValidationErrorFor('title');

    $this->school->call('DELETE', "/topics/$b")->assertJsonValidationErrorFor('to');
    $this->school->call('DELETE', "/topics/$b", ['to' => $c])->assertJsonValidationErrorFor('to');
    $this->school->call('DELETE', "/topics/$b", ['to' => $a])->assertOk();
    expect(($this->tree)())->toBe(['Mate' => 2, 'Mate › Ecuaciones' => 1])->and(($this->table)('questions')->where('id', $question)->value('skill_id'))->toBe($a);

    $deep = $c;
    foreach (range(3, 6) as $n) {
        $deep = ($this->category)("Nivel $n", $deep);
    }
    $this->school->call('POST', "/banks/{$this->bank}/topics", ['title' => 'Una más', 'parent' => $deep])->assertJsonValidationErrorFor('parent');
});

it('sin categoría ni nivel se guarda igual: sirve en un examen y no sale en la práctica por niveles', function (): void {
    $id = ($this->make)(null, ['level' => null]);
    $this->school->call('GET', "/questions/$id")->assertJsonPath('data.level', null);
    expect(($this->tree)())->toBe(['Sin categoría' => 1]);
    $topic = $this->school->call('GET', '/bank')->json('data.topics.0.id');
    $at = ($this->quiz)(['picks' => [['topic' => $topic, 'level' => null, 'count' => 1, 'points' => 1]]]);
    $this->school->call('GET', "/courses/{$at[0]}/exam-topics")->assertJsonPath('data.0.counts.0', 1);
    ($this->as)('ana');
    $this->school->call('GET', '/practice')->assertOk()->assertJsonMissing(['title' => 'Sin categoría']);
    expect(($this->start)($at)['questions'])->toHaveCount(1);
});

it('un juego entra en una práctica que corrige al momento, se juega ahí y cuenta; en un examen no entra', function (): void {
    $game = ($this->make)(null, [], 'memory_pairs');
    $course = $this->school->call('POST', '/courses', ['title' => 'Otro'])->json('data');
    $body = fn (string $how): array => ['section_id' => $course['sections'][0]['id'], 'type' => 'QUIZ', 'title' => 'P',
        'graded' => ['questions' => [['id' => $game, 'points' => 4]], 'minutes' => null, 'attempts' => 3, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', 'behaviour' => $how]];
    $this->school->call('POST', "/courses/{$course['id']}/items", $body('DEFERRED'))->assertJsonValidationErrorFor('graded.questions');

    $at = ($this->quiz)(['questions' => [['id' => $game, 'points' => 4]], 'attempts' => 3, 'behaviour' => 'IMMEDIATE']);
    ($this->as)('ana');
    $attempt = ($this->start)($at);
    $question = $attempt['questions'][0];
    expect($question['board']['turn'])->toBe(0)->and($question['response'])->toBeNull();
    $move = fn (int $turn, array $move) => $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/questions/{$question['id']}/move", ['turn' => $turn, 'move' => $move]);
    $played = $move(0, ['card' => 0])->assertOk()->json('data');
    expect($played['board']['turn'])->toBe(1);
    // La misma jugada otra vez no se juega de nuevo
    $move(0, ['card' => 1])->assertOk()->assertJsonPath('data.board.turn', 1);
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertSuccessful();
    $move(1, ['card' => 1])->assertConflict();
});

it('exporta lo que se está viendo, con cada categoría dentro de la suya', function (): void {
    ($this->moodle)(['save' => '1', 'publish' => '1']);
    $topic = collect($this->school->call('GET', '/bank')->json('data.topics'))->firstWhere('title', 'Bloque 4')['id'];
    $file = $this->school->call('GET', "/banks/{$this->bank}/export?format=xml&topic=$topic")->assertOk()->json('data');
    expect($file['count'])->toBe(10)->and($file['text'])->toContain('$course$/top/Matemática/Bloque 4')->not->toContain('Bloque 5');
});

it('al azar salen juegos solo donde se corrige al momento, y los números cuentan lo mismo que el sorteo', function (): void {
    $topic = ($this->category)('Memoria');
    ($this->make)($topic);
    ($this->make)($topic, [], 'memory_pairs');
    $pick = ['picks' => [['topic' => $topic, 'level' => null, 'count' => 2, 'points' => 1]]];
    $at = ($this->quiz)([...$pick, 'behaviour' => 'IMMEDIATE']);
    $count = fn (string $more): int => array_sum(collect($this->school->call('GET', "/courses/{$at[0]}/exam-topics$more")->assertOk()->json('data'))->firstWhere('id', $topic)['counts']);
    expect($count(''))->toBe(1)->and($count('?games=1'))->toBe(2);

    $course = $this->school->call('POST', '/courses', ['title' => 'Otro'])->json('data');
    foreach (['DEFERRED', 'INTERACTIVE'] as $how) {
        $item = ['section_id' => $course['sections'][0]['id'], 'type' => 'QUIZ', 'title' => 'P', 'graded' => ['questions' => [], 'minutes' => null, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', 'behaviour' => $how, ...$pick]];
        $this->school->call('POST', "/courses/{$course['id']}/items", $item)->assertCreated();
        expect($this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk()->json('data.problem'))->toContain('quedan 1');
    }

    ($this->as)('ana');
    expect(array_column(($this->start)($at)['questions'], 'kind'))->toContain('memory_pairs', 'single');
});

it('para practicar, cada categoría llega con su camino completo una sola vez', function (): void {
    $mother = ($this->category)('Física');
    ($this->make)($mother);
    ($this->make)(($this->category)('Ondas', ($this->category)('Mecánica', $mother)));
    $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data.id');
    expect(array_column($this->school->call('GET', "/courses/$course/practice-topics")->assertOk()->json('data'), 'path'))->toBe(['Física', 'Física › Mecánica › Ondas'])
        ->and(array_column($this->school->call('GET', '/rewards/manage')->assertOk()->json('data.topics'), 'path'))->toBe(['Física', 'Física › Mecánica › Ondas']);
});

it('el banco dice desde el inicio si el plan deja exportar', function (): void {
    $this->school->call('GET', '/bank')->assertJsonPath('data.can_export', true);
    $plan = School::db()->table('plans')->where('code', 'PROFESIONAL')->value('id');
    School::db()->table('tenant_subscriptions')->insert(['tenant_id' => $this->school->tenant, 'plan_id' => $plan, 'plan_name' => 'Profesional', 'is_trial' => false, 'price' => 590, 'started_on' => now()->subDay()->toDateString(), 'ends_on' => now()->addDays(20)->toDateString(),
        'limits_json' => json_encode([...School::db()->table('plan_limits')->where('plan_id', $plan)->pluck('value', 'key')->all(), 'EXPORT' => 0])]);
    $this->school->call('GET', '/bank')->assertJsonPath('data.can_export', false);
    expect($this->school->call('GET', "/banks/{$this->bank}/export?format=xml")->status())->not->toBe(200);
});
