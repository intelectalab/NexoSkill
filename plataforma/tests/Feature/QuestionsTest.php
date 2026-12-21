<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\School;

const EXPLANATION = 'EXPLICACION-RESERVADA';
const HINT = 'PISTA-RESERVADA';

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->as = fn (string $email) => $this->school->call('DELETE', '/session') && $this->school->signIn($email)->assertOk();
    ($this->as)('docente@ejemplo.test');
    $this->bank = $this->school->call('GET', '/bank')->assertOk()->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Geografía', 'title' => 'Capitales'])->assertCreated()->json('topic_id');
});

/** @return array<string, mixed> una pregunta lista para enviar */
function question(string $topic, string $kind = 'single', array $over = []): array
{
    return [
        'topic_id' => $topic, 'level' => 2, 'kind' => $kind, 'stem' => "¿Pregunta de tipo $kind?", 'hint' => HINT, 'explanation' => EXPLANATION,
        'content' => sampleContent($kind), 'publish' => true, ...$over,
    ];
}

/** Publica un curso con una actividad y matricula a Ana. Devuelve [curso, elemento]. */
function activity(School $school, array $questionIds, string $student, array $rule = []): array
{
    $course = $school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $data = $school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'ACTIVITY', 'title' => 'Practica', 'question_ids' => $questionIds, 'rule' => $rule])
        ->assertCreated()->json('data');
    $school->call('POST', "/courses/{$course['id']}/participants", ['student_ids' => [$student]]);
    $school->call('POST', "/courses/{$course['id']}/publish")->assertOk();

    return [$course['id'], $data['sections'][0]['items'][0]['id']];
}

it('un docente crea y publica cada tipo, y lo recupera igual para editarlo', function (string $kind): void {
    $saved = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind))->assertCreated()->json('data');

    expect($saved)->toMatchArray(['kind' => $kind, 'status' => 'PUBLISHED', 'version' => 1, 'has_changes' => false, 'hint' => HINT, 'explanation' => EXPLANATION, 'can_change' => true]);
    // Lo que muestra el formulario se puede volver a guardar tal cual
    $this->school->call('PUT', "/questions/{$saved['id']}", [...question($this->topic, $kind), 'content' => $saved['content']])->assertOk()->assertJsonPath('data.content', $saved['content']);
})->with(['single', 'tf', 'multi', 'match', 'order', 'drag_words', 'essay', 'numeric', 'short_text']);

it('el catálogo marca con formulario los mismos tipos que sabe corregir', function (): void {
    expect(DB::table('question_kinds')->where('has_builder', true)->orderBy('code')->pluck('code')->all())
        ->toBe(collect(KindCatalog::codes())->sort()->values()->all());
});

it('la respuesta correcta nunca llega al alumno antes de tiempo', function (string $kind): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);

    ($this->as)('ana@ejemplo.test');
    foreach (["/learn/courses/$course", "/learn/courses/$course/items/$item"] as $path) {
        $response = $this->school->call('GET', $path)->assertOk();
        foreach ([EXPLANATION, HINT, 'Modelo secreto', 'capital inca', 'Refleja la', '"correct', '"secret', '"accepted', '"tolerance', '"feedback', '"solution', 'question_ids', 'question_version'] as $secret) {
            $response->assertDontSee($secret, false);
        }
    }
    // Y las rutas del banco no existen para él
    foreach (['/bank', "/questions/$id", "/banks/{$this->bank}/questions"] as $path) {
        $this->school->call('GET', $path)->assertForbidden();
    }
    $this->school->call('POST', '/questions/preview', [...question($this->topic, $kind), 'seed' => 1])->assertForbidden();
})->with(['single', 'tf', 'multi', 'match', 'order', 'drag_words', 'essay', 'numeric', 'short_text']);

it('al primer fallo llega la pista y su error; al segundo, la explicación', function (): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);

    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $shown = $this->school->call('GET', $path)->json('data.content.activity.questions.0');
    $send = fn (string $text, ?string $key = null) => $this->school->call('POST', "$path/questions/{$shown['id']}", ['key' => $key ?? (string) Str::uuid(), 'response' => ['selected' => idOf($shown['prompt']['options'], $text)]]);

    $key = (string) Str::uuid();
    $first = $send('Cusco', $key)->assertOk()->assertJsonPath('data.finished', false)->json('data.result');
    expect($first)->toMatchArray(['state' => 'RETRY', 'hint' => HINT, 'feedback' => ['Fue la capital inca.'], 'discarded' => [idOf($shown['prompt']['options'], 'Cusco')]])
        ->and($first)->not->toHaveKeys(['solution', 'explanation']);
    // Repetir la petición no gasta el segundo intento; con otra respuesta, se rechaza
    expect($send('Cusco', $key)->assertOk()->json('data.result'))->toEqual($first);
    $send('Lima', $key)->assertStatus(409)->assertJsonPath('code', 'KEY_REUSED');
    // Recargar retoma donde estaba, sin mostrar la correcta
    $this->school->call('GET', $path)->assertJsonPath('data.content.activity.questions.0.result.state', 'RETRY')->assertJsonPath('data.done', false)->assertDontSee(EXPLANATION);

    $second = $send('Puno')->assertJsonPath('data.finished', true);
    expect((float) $second->json('data.percent'))->toBe(0.0);
    $second->assertJsonPath('data.result.state', 'WRONG')->assertJsonPath('data.result.explanation', EXPLANATION)
        ->assertJsonPath('data.result.solution.selected', idOf($shown['prompt']['options'], 'Lima'));
    $send('Lima')->assertStatus(409)->assertJsonPath('code', 'ALREADY_ANSWERED');
    $this->school->call('GET', "/learn/courses/$course")->assertJsonPath('data.progress', 100);
});

it('una respuesta vacía o manipulada no gasta el intento', function (): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, 'numeric'))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $q = $this->school->call('GET', $path)->json('data.content.activity.questions.0.id');

    foreach ([[], ['value' => ''], ['value' => 'abc'], ['value' => ['3.5']], ['points' => 100, 'correct' => true]] as $response) {
        $this->school->call('POST', "$path/questions/$q", ['key' => (string) Str::uuid(), 'response' => $response])->assertJsonValidationErrorFor('response');
    }
    $this->school->call('POST', "$path/questions/$q", ['key' => (string) Str::uuid(), 'response' => ['value' => '3,5']])->assertJsonPath('data.result.state', 'CORRECT')->assertJsonPath('data.finished', true);
    expect(School::db()->table('submission_answers')->where('user_id', $this->ana)->count())->toBe(1);
});

it('editar una pregunta publicada no cambia notas ni intentos anteriores', function (): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    $path = "/learn/courses/$course/items/$item";
    ($this->as)('ana@ejemplo.test');
    $q = $this->school->call('GET', $path)->json('data.content.activity.questions.0');
    $this->school->call('POST', "$path/questions/{$q['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($q['prompt']['options'], 'Lima')]])->assertJsonPath('data.finished', true);
    $before = $this->school->call('GET', $path)->json('data.content.activity');
    expect((float) $before['percent'])->toBe(100.0);

    // La cambia sin publicar: los alumnos siguen con la anterior. Después publica
    ($this->as)('docente@ejemplo.test');
    $change = question($this->topic, over: ['stem' => '¿Otra pregunta?', 'content' => ['options' => [['text' => 'Cusco', 'correct' => true], ['text' => 'Lima'], ['text' => 'Ica']]]]);
    $this->school->call('PUT', "/questions/$id", [...$change, 'publish' => false])->assertJsonPath('data.version', 2)->assertJsonPath('data.has_changes', true);
    ($this->as)('ana@ejemplo.test');
    $this->school->call('POST', "$path/again")->assertJsonPath('data.attempt', 2)->assertJsonPath('data.questions.0.prompt.stem', '¿Pregunta de tipo single?');
    expect(School::db()->table('submissions')->where('user_id', $this->ana)->where('attempt_number', 1)->value('grade_percent'))->toEqual('100.00');

    ($this->as)('docente@ejemplo.test');
    $this->school->call('PUT', "/questions/$id", $change)->assertJsonPath('data.version', 2)->assertJsonPath('data.has_changes', false);
    ($this->as)('ana@ejemplo.test');
    // El intento en curso conserva la versión que se le entregó
    $q = $this->school->call('GET', $path)->assertJsonPath('data.content.activity.questions.0.prompt.stem', '¿Pregunta de tipo single?')->json('data.content.activity.questions.0');
    $this->school->call('POST', "$path/questions/{$q['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => idOf($q['prompt']['options'], 'Lima')]])->assertJsonPath('data.result.state', 'CORRECT');
    $this->school->call('POST', "$path/again")->assertJsonPath('data.attempt', 3)->assertJsonPath('data.questions.0.prompt.stem', '¿Otra pregunta?');
});

it('nadie responde el intento de otro, ni una actividad que no le toca', function (): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    [$otherCourse, $otherItem] = activity($this->school, [$id], $this->beto);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $q = $this->school->call('GET', $path)->json('data.content.activity.questions.0');
    $body = fn (): array => ['key' => (string) Str::uuid(), 'response' => ['selected' => $q['prompt']['options'][0]['id']]];
    // Marcarla como terminada no sirve: hay que resolverla
    $this->school->call('POST', "$path/done")->assertUnprocessable();

    ($this->as)('beto@ejemplo.test');
    $this->school->call('POST', "$path/questions/{$q['id']}", $body())->assertNotFound();
    $this->school->call('GET', "/learn/courses/$otherCourse/items/$otherItem")->assertOk();
    $this->school->call('POST', "/learn/courses/$otherCourse/items/$otherItem/questions/{$q['id']}", $body())->assertNotFound();
    ($this->as)('docente@ejemplo.test');
    $this->school->call('POST', "$path/questions/{$q['id']}", $body())->assertForbidden();
});

it('una actividad cerrada se repasa, pero ya no recibe respuestas', function (): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, 'numeric'))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana, ['closes_at' => now()->addHour()->toIso8601String()]);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $q = $this->school->call('GET', $path)->json('data.content.activity.questions.0.id');
    $this->school->call('POST', "$path/questions/$q", ['key' => (string) Str::uuid(), 'response' => ['value' => '3.5']])->assertJsonPath('data.finished', true);

    $this->travel(2)->hours();
    $this->school->call('GET', $path)->assertOk();
    $this->school->call('POST', "$path/again")->assertStatus(423);
});

it('una respuesta abierta queda para el docente y todavía no tiene nota', function (): void {
    $ids = array_map(fn (string $kind): string => $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind))->json('data.id'), ['numeric', 'essay']);
    [$course, $item] = activity($this->school, $ids, $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    [$number, $essay] = $this->school->call('GET', $path)->json('data.content.activity.questions');
    $this->school->call('POST', "$path/questions/{$number['id']}", ['key' => (string) Str::uuid(), 'response' => ['value' => '3.5']])->assertJsonPath('data.finished', false);
    $this->school->call('POST', "$path/questions/{$essay['id']}", ['key' => (string) Str::uuid(), 'response' => ['text' => 'Mi respuesta de prueba']])
        ->assertJsonPath('data.result.state', 'SENT')->assertJsonPath('data.finished', true)->assertJsonPath('data.percent', null);

    expect(School::db()->table('submissions')->where('user_id', $this->ana)->value('status'))->toBe('IN_REVIEW')
        ->and(School::db()->table('manual_reviews')->where('user_id', $this->ana)->whereNull('released_at')->count())->toBe(1);
});

it('la vista previa corrige igual y no guarda nada', function (): void {
    $draft = [...question($this->topic, 'order'), 'seed' => 1234];
    $shown = $this->school->call('POST', '/questions/preview', $draft)->assertOk()->json('data');
    $sequence = array_map(fn (string $t): string => idOf($shown['prompt']['items'], $t), ['Uno', 'Dos', 'Tres', 'Cuatro']);

    $this->school->call('POST', '/questions/preview', [...$draft, 'response' => ['sequence' => $sequence]])->assertJsonPath('data.result.state', 'CORRECT');
    $this->school->call('POST', '/questions/preview', [...$draft, 'response' => ['sequence' => array_reverse($sequence)]])->assertJsonPath('data.result.state', 'RETRY');
    $this->school->call('POST', '/questions/preview', [...$draft, 'response' => ['sequence' => array_reverse($sequence)], 'try' => 2])->assertJsonPath('data.result.state', 'WRONG');
    $this->school->call('POST', '/questions/preview', [...$draft, 'stem' => '', 'explanation' => '', 'content' => ['items' => ['a']]])
        ->assertJsonValidationErrors(['stem', 'explanation', 'content.items']);
    $this->school->call('GET', "/banks/{$this->bank}/questions")->assertJsonPath('meta.total', 0);
});

it('en el banco general todos ven y agregan; cada pregunta la cambia su autor o el administrador', function (): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic))->json('data.id');
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    ($this->as)('otro@ejemplo.test');
    $this->school->call('GET', "/banks/{$this->bank}/questions")->assertJsonPath('data.0.can_change', false);
    $this->school->call('GET', "/questions/$id")->assertJsonPath('data.can_change', false);
    $this->school->call('PUT', "/questions/$id", question($this->topic))->assertForbidden();
    $this->school->call('DELETE', "/questions/$id")->assertForbidden();
    $this->school->call('PUT', "/topics/{$this->topic}", ['unit' => 'X', 'title' => 'Y'])->assertForbidden();
    $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic))->assertCreated();

    $this->school->call('DELETE', '/session');
    $this->school->asAdmin()->call('PUT', "/questions/$id", question($this->topic))->assertOk();
});

it('una pregunta propia de un curso no aparece en el general, en otro curso ni para otro docente', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Uno'])->json('data');
    $other = $this->school->call('POST', '/courses', ['title' => 'Dos'])->json('data');
    $bank = $this->school->call('GET', "/courses/{$course['id']}/bank")->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'U', 'title' => 'T'])->json('topic_id');
    $id = $this->school->call('POST', "/banks/$bank/questions", question($topic))->json('data.id');

    $this->school->call('GET', "/banks/{$this->bank}/questions")->assertJsonPath('meta.total', 0);
    $this->school->call('POST', "/courses/{$other['id']}/bank/questions", ['question_ids' => [$id]])->assertNoContent();
    $otherBank = $this->school->call('GET', "/courses/{$other['id']}/bank")->json('data.id');
    $this->school->call('GET', "/banks/$otherBank/questions")->assertJsonPath('meta.total', 0);
    $this->school->call('POST', "/courses/{$other['id']}/items", ['section_id' => $other['sections'][0]['id'], 'type' => 'ACTIVITY', 'title' => 'X', 'question_ids' => [$id]])->assertJsonValidationErrorFor('question_ids');
    // Un tema de otro banco tampoco sirve
    $this->school->call('POST', "/banks/{$this->bank}/questions", question($topic))->assertJsonValidationErrorFor('topic_id');

    $this->school->person('TEACHER', 'otro@ejemplo.test');
    ($this->as)('otro@ejemplo.test');
    $this->school->call('GET', "/courses/{$course['id']}/bank")->assertForbidden();
    $this->school->call('GET', "/questions/$id")->assertForbidden();

    // Al pasarla al general, el curso la conserva
    ($this->as)('docente@ejemplo.test');
    $this->school->call('POST', "/questions/$id/general", ['topic_id' => $topic])->assertJsonValidationErrorFor('topic_id');
    $this->school->call('POST', "/questions/$id/general", ['topic_id' => $this->topic])->assertNoContent();
    $this->school->call('GET', "/banks/{$this->bank}/questions")->assertJsonPath('meta.total', 1);
    $this->school->call('GET', "/banks/$bank/questions")->assertJsonPath('data.0.brought', true);
});

it('otra institución no alcanza el banco por ninguna ruta', function (): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic))->json('data.id');
    $other = (new School($this))->asAdmin();
    $other->call('GET', "/questions/$id")->assertNotFound();
    $other->call('PUT', "/questions/$id", question($this->topic))->assertNotFound();
    $other->call('GET', "/banks/{$this->bank}/questions")->assertNotFound();
    $other->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'a', 'title' => 'b'])->assertNotFound();
    $other->call('PUT', "/topics/{$this->topic}", ['unit' => 'a', 'title' => 'b'])->assertNotFound();
});

it('una pregunta en uso no se quita; una publicada se archiva y un borrador se borra', function (): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    $this->school->call('DELETE', "/questions/$id")->assertJsonPath('errors.question.0', 'Está en uso. Quítala antes de: «Practica» de «Curso».');

    // Quitada del borrador se archiva, y los alumnos siguen con la versión publicada del curso
    $this->school->call('DELETE', "/items/$item")->assertOk();
    $this->school->call('DELETE', "/questions/$id")->assertNoContent();
    $this->school->call('GET', "/banks/{$this->bank}/questions")->assertJsonPath('meta.total', 0);
    $this->school->call('GET', "/banks/{$this->bank}/questions?status=ARCHIVED")->assertJsonPath('meta.total', 1);
    $this->school->call('DELETE', "/topics/{$this->topic}")->assertJsonValidationErrorFor('topic');
    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk();
    ($this->as)('docente@ejemplo.test');
    $this->school->call('POST', "/questions/$id/restore")->assertNoContent();

    $draft = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, over: ['publish' => false]))->assertJsonPath('data.status', 'DRAFT')->json('data.id');
    $this->school->call('DELETE', "/questions/$draft")->assertNoContent();
    expect(School::db()->table('questions')->where('id', $draft)->exists())->toBeFalse();
});

it('una pregunta sin publicar no entra en una actividad', function (): void {
    $draft = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, over: ['publish' => false]))->json('data.id');
    $course = $this->school->call('POST', '/courses', ['title' => 'Uno'])->json('data');
    foreach ([[$draft], [], [(string) Str::uuid()]] as $ids) {
        $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'ACTIVITY', 'title' => 'X', 'question_ids' => $ids])->assertJsonValidationErrorFor('question_ids');
    }
});

it('los temas no se repiten ni se necesitan en círculo', function (): void {
    $add = fn (string $title, array $before = []) => $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Geografía', 'title' => $title, 'before' => $before]);
    $add('Capitales')->assertJsonValidationErrorFor('title');
    $b = $add('Regiones', [$this->topic])->assertCreated()->json('topic_id');
    $c = $add('Climas', [$b])->json('topic_id');

    $this->school->call('PUT', "/topics/{$this->topic}", ['unit' => 'Geografía', 'title' => 'Capitales', 'before' => [$c]])->assertJsonValidationErrorFor('before');
    $this->school->call('PUT', "/topics/{$this->topic}", ['unit' => 'Geografía', 'title' => 'Capitales', 'before' => [$this->topic]])->assertJsonValidationErrorFor('before');
    $this->school->call('PUT', "/topics/$c", ['unit' => 'Geografía', 'title' => 'Climas', 'before' => [$this->topic]])->assertOk();
    $this->school->call('DELETE', "/topics/$c")->assertOk()->assertJsonCount(2, 'data.topics');
});

it('la lista del banco se filtra y se busca', function (): void {
    foreach (['single', 'numeric', 'tf'] as $i => $kind) {
        $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind, ['level' => $i + 1, 'publish' => $kind !== 'tf']));
    }
    $total = fn (string $query): int => $this->school->call('GET', "/banks/{$this->bank}/questions?$query")->assertOk()->json('meta.total');

    expect([$total(''), $total('kind=numeric'), $total('level=3'), $total('status=DRAFT'), $total('q=TIPO+SINGLE'), $total('q=100%25'), $total("topic={$this->topic}")])->toBe([3, 1, 1, 1, 1, 0, 3]);
});
