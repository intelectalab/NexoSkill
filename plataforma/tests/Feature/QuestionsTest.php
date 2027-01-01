<?php

declare(strict_types=1);

use App\Modules\Files\Infrastructure\VirusScanner;
use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->beto = $this->school->person(email: 'beto@ejemplo.test');
    $this->as = fn (string $email) => $this->school->call('DELETE', '/session') && $this->school->signIn($email)->assertOk();
    School::$audio = $this->school->file($this->teacher);
    School::$image = $this->school->picture($this->teacher);
    ($this->as)('docente@ejemplo.test');
    $this->bank = $this->school->call('GET', '/bank')->assertOk()->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Geografía', 'title' => 'Capitales'])->assertCreated()->json('topic_id');
});

it('un docente crea y publica cada tipo, y lo recupera igual para editarlo', function (string $kind): void {
    $saved = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind))->assertCreated()->json('data');

    expect($saved)->toMatchArray(['kind' => $kind, 'status' => 'PUBLISHED', 'version' => 1, 'has_changes' => false, 'hint' => HINT, 'explanation' => EXPLANATION, 'can_change' => true]);
    // Lo que muestra el formulario se puede volver a guardar tal cual
    $this->school->call('PUT', "/questions/{$saved['id']}", [...question($this->topic, $kind), 'content' => $saved['content']])->assertOk()->assertJsonPath('data.content', $saved['content']);
})->with(KindCatalog::codes());

it('el catálogo marca con formulario los mismos tipos que sabe corregir', function (): void {
    expect(DB::table('question_kinds')->where('has_builder', true)->pluck('code')->sort()->values()->all())
        ->toBe(collect(KindCatalog::codes())->sort()->values()->all());
});

it('la respuesta correcta nunca llega al alumno antes de tiempo', function (string $kind): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);

    ($this->as)('ana@ejemplo.test');
    foreach (["/learn/courses/$course", "/learn/courses/$course/items/$item"] as $path) {
        $response = $this->school->call('GET', $path)->assertOk();
        foreach ([EXPLANATION, HINT, 'Modelo secreto', 'capital inca', 'Refleja la', 'RESERVADO', '"answers', '"written', '"marked', '"pairs', '"cards":[{"front', '"correct', '"secret', '"accepted', '"tolerance', '"zones', '"names', '"years', '"values', '"distance', '"scenes', '"useful', '"feedback', '"solution', '"places', '"role', 'question_ids', 'question_version'] as $secret) {
            $response->assertDontSee($secret, false);
        }
    }
    // Y las rutas del banco no existen para él
    foreach (['/bank', "/questions/$id", "/banks/{$this->bank}/questions"] as $path) {
        $this->school->call('GET', $path)->assertForbidden();
    }
    $this->school->call('POST', '/questions/preview', [...question($this->topic, $kind), 'seed' => 1])->assertForbidden();
})->with(KindCatalog::codes());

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

it('cada tipo se mira con su respuesta y su explicación, sin abrir el formulario; solo el personal de ese banco', function (string $kind): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind))->json('data.id');
    $seen = $this->school->call('GET', "/questions/$id/look")->assertOk()->json('data');
    expect($seen)->toMatchArray(['id' => $id, 'kind' => $kind, 'number' => 1, 'topic' => 'Capitales', 'status' => 'PUBLISHED', 'course_id' => null, 'can_change' => true])
        ->and($seen['explanation'])->not->toBe('')->and($seen)->toHaveKeys(['solution', 'prompt.stem', 'versions']);

    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', "/questions/$id/look")->assertForbidden();
})->with(KindCatalog::codes());

it('la de un curso no la mira otro docente ni otra institución', function (): void {
    $course = $this->school->call('POST', '/courses', ['title' => 'Uno'])->json('data.id');
    $bank = $this->school->call('GET', "/courses/$course/bank")->json('data.id');
    $id = $this->school->call('POST', "/banks/$bank/questions", question(null))->json('data.id');
    $this->school->call('GET', "/questions/$id/look")->assertOk()->assertJsonPath('data.course_id', $course);
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    ($this->as)('otro@ejemplo.test');
    $this->school->call('GET', "/questions/$id/look")->assertForbidden();
    (new School($this))->asAdmin()->call('GET', "/questions/$id/look")->assertNotFound();
});

it('con variables se mira una versión y se pasa a otra; para una actividad, la que está publicada', function (): void {
    $made = [...question($this->topic, 'quantity'), 'stem' => 'Recorre {a} tramos de 24 km cada hora. ¿A qué velocidad va?'];
    $made['content']['variables'] = [['name' => 'a', 'from' => 2, 'to' => 5, 'step' => 1]];
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", $made)->assertCreated()->json('data.id');
    $look = fn (string $query): array => $this->school->call('GET', "/questions/$id/look?$query")->assertOk()->json('data');
    $one = $look('number=1');
    expect($one['versions'])->toBe(4)->and($one['number'])->toBe(1)->and($one['prompt']['stem'])->not->toContain('{');
    $two = $look('number=2');
    expect($two['number'])->toBe(2)->and($two['prompt']['stem'])->not->toBe($one['prompt']['stem'])->and($two['solution'])->not->toBe($one['solution'])
        ->and($look('number='.($one['versions'] + 1))['number'])->toBe(1);

    $this->school->call('PUT', "/questions/$id", [...$made, 'explanation' => 'Otra explicación', 'publish' => false])->assertOk();
    expect($look('')['explanation'])->toBe('Otra explicación')->and($look('published=1')['explanation'])->not->toBe('Otra explicación');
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
    School::changesWait();
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    $this->school->call('DELETE', "/questions/$id")->assertJsonPath('errors.question.0', 'Está en uso. Quítala antes de: «Practica» de «Curso».');

    // Quitada del borrador se archiva, y los alumnos siguen con la versión publicada del curso
    $this->school->call('DELETE', "/items/$item")->assertOk();
    $this->school->call('DELETE', "/questions/$id")->assertNoContent();
    $this->school->call('GET', "/banks/{$this->bank}/questions")->assertJsonPath('meta.total', 0);
    $this->school->call('GET', "/banks/{$this->bank}/questions?status=ARCHIVED")->assertJsonPath('meta.total', 1);
    $this->school->call('DELETE', "/topics/{$this->topic}")->assertJsonValidationErrorFor('to');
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
    // Quedan Geografía y, dentro, Capitales y Regiones
    $this->school->call('DELETE', "/topics/$c")->assertOk()->assertJsonCount(3, 'data.topics');
});

it('la lista del banco se filtra y se busca', function (): void {
    foreach (['single', 'numeric', 'tf'] as $i => $kind) {
        $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind, ['level' => $i + 1, 'publish' => $kind !== 'tf']));
    }
    $total = fn (string $query): int => $this->school->call('GET', "/banks/{$this->bank}/questions?$query")->assertOk()->json('meta.total');

    expect([$total(''), $total('kind=numeric'), $total('level=3'), $total('status=DRAFT'), $total('q=TIPO+SINGLE'), $total('q=100%25'), $total("topic={$this->topic}")])->toBe([3, 1, 1, 1, 1, 0, 3]);
});

it('un juego se juega en el servidor, jugada por jugada', function (): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, 'memory_pairs'))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $q = $this->school->call('GET', $path)->assertDontSee('RESERVADO')->json('data.content.activity.questions.0');
    expect($q['board'])->toMatchArray(['turn' => 0, 'found' => 0])->and($q['board']['cards'])->toHaveCount(6);
    $move = fn (int $turn, array $move) => $this->school->call('POST', "$path/questions/{$q['id']}/moves", ['turn' => $turn, 'move' => $move]);

    $first = $move(0, ['card' => 0])->assertOk()->assertJsonPath('data.board.turn', 1)->json('data.board');
    expect($first['cards'][0]['text'])->toStartWith('RESERVADO')->and($first['cards'][1]['text'])->toBeNull();
    // La red repite la jugada, o la hace otra pestaña: no cuenta
    expect($move(0, ['card' => 1])->assertOk()->json('data.board'))->toBe($first);
    $move(1, ['card' => 0])->assertJsonValidationErrorFor('response');
    $move(1, ['found' => [0, 1, 2]])->assertJsonValidationErrorFor('response');
    // Tampoco se responde de una vez
    $this->school->call('POST', "$path/questions/{$q['id']}", ['key' => (string) Str::uuid(), 'response' => ['found' => [0, 1, 2]]])->assertJsonValidationErrorFor('response');
    $this->school->call('GET', $path)->assertJsonPath('data.content.activity.questions.0.board.turn', 1);

    // Con la memoria perfecta: recuerda lo que vio
    $turn = 1;
    $seen = [0 => $first['cards'][0]['text']];
    $result = null;
    $flip = function (int $card) use (&$turn, &$seen, &$result, $move): void {
        $data = $move($turn++, ['card' => $card])->assertOk()->json('data');
        $seen[$card] = $data['board']['cards'][$card]['text'];
        $result = $data;
    };
    $flip(1);
    foreach ([2, 4] as $card) {
        $flip($card);
        $flip($card + 1);
    }
    foreach (['1', '2', '3'] as $pair) {
        $cards = array_keys(array_filter($seen, fn (string $t): bool => str_ends_with($t, $pair)));
        if (! $result['board']['cards'][$cards[0]]['found']) {
            $flip($cards[0]);
            $flip($cards[1]);
        }
    }
    expect($result)->toMatchArray(['finished' => true])->and((float) $result['percent'])->toBe(100.0)->and($result['result']['state'])->toBe('CORRECT')->and($result['result']['explanation'])->toBe(EXPLANATION);
    $move($turn, ['card' => 0])->assertOk()->assertJsonPath('data.result.state', 'CORRECT')->assertJsonPath('data.board.turn', $turn);
    $this->school->call('GET', "/learn/courses/$course")->assertJsonPath('data.progress', 100);

    ($this->as)('beto@ejemplo.test');
    $move(0, ['card' => 0])->assertNotFound();
});

it('el reloj del contrarreloj es el del servidor', function (): void {
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, 'time_attack'))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $q = $this->school->call('GET', $path)->json('data.content.activity.questions.0.id');
    $move = fn (int $turn, array $move) => $this->school->call('POST', "$path/questions/$q/moves", ['turn' => $turn, 'move' => $move]);

    $this->freezeTime();
    $move(0, ['start' => true])->assertJsonPath('data.board.left', 60000);
    $this->travel(20)->seconds();
    $this->school->call('GET', $path)->assertJsonPath('data.content.activity.questions.0.board.left', 40000);
    $this->travel(50)->seconds();
    $move(1, ['value' => 5, 'at' => 0])->assertJsonPath('data.board.hits', 0)->assertJsonPath('data.result.state', 'WRONG')->assertJsonPath('data.finished', true);
});

it('la vista previa juega sin guardar', function (): void {
    $draft = [...question($this->topic, 'recall_cards'), 'seed' => 99];
    $this->school->call('POST', '/questions/preview', $draft)->assertJsonPath('data.board.back', null)->assertJsonPath('data.result', null);
    $moves = [];
    foreach (range(1, 3) as $i) {
        array_push($moves, ['move' => ['flip' => true], 'at' => $i], ['move' => ['known' => true], 'at' => $i]);
    }
    $this->school->call('POST', '/questions/preview', [...$draft, 'moves' => $moves])->assertJsonPath('data.board.turn', 6)->assertJsonPath('data.result.state', 'CORRECT');
    expect(School::db()->table('game_states')->where('tenant_id', $this->school->tenant)->count())->toBe(0);
});

it('un audio solo lo usa quien lo subió o quien puede abrir una pregunta que ya lo tiene', function (): void {
    $save = fn (string $audio, bool $publish = true) => $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, 'dictation', ['publish' => $publish, 'content' => ['audio' => ['id' => $audio], 'text' => 'Hola']]));
    $other = $this->school->person('TEACHER', 'otro@ejemplo.test');

    foreach ([$this->school->file($other), $this->school->file($this->teacher, 'course_resource'), $this->school->file($this->ana, 'answer_recording'), $this->school->file($this->teacher, status: 'INFECTED'),
        (string) Str::uuid(), '00000000-0000-0000-0000-000000000000'] as $bad) {
        $save($bad)->assertJsonValidationErrorFor('content.audio');
    }
    // Sin revisar se guarda como borrador, pero no se publica
    $pending = $this->school->file($this->teacher, status: 'PENDING');
    $save($pending)->assertJsonValidationErrorFor('content.audio');
    $save($pending, false)->assertCreated();

    $save(School::$audio)->assertCreated();
    ($this->as)('otro@ejemplo.test');
    $this->school->call('GET', '/question-audio/'.School::$audio)->assertOk();
    $save(School::$audio)->assertCreated();

    // El de un curso ajeno, no
    ($this->as)('docente@ejemplo.test');
    $course = $this->school->call('POST', '/courses', ['title' => 'Uno'])->json('data.id');
    $bank = $this->school->call('GET', "/courses/$course/bank")->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'U', 'title' => 'T'])->json('topic_id');
    $own = $this->school->file($this->teacher);
    $this->school->call('POST', "/banks/$bank/questions", question($topic, 'dictation', ['content' => ['audio' => ['id' => $own], 'text' => 'Hola']]))->assertCreated();
    ($this->as)('otro@ejemplo.test');
    $this->school->call('GET', "/question-audio/$own")->assertNotFound();
    $save($own)->assertJsonValidationErrorFor('content.audio');
});

it('el alumno recibe un enlace al audio que solo le sirve a él', function (): void {
    Storage::fake('files');
    Storage::disk('files')->put(School::$audio, 'sonido');
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, 'audio_single'))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $url = Str::after($this->school->call('GET', "/learn/courses/$course/items/$item")->json('data.content.activity.questions.0.prompt.audio'), '/api/v1');
    $this->school->call('GET', $url)->assertOk()->assertHeader('Content-Type', 'audio/webm');
    ($this->as)('beto@ejemplo.test');
    $this->school->call('GET', $url)->assertForbidden();
    $this->school->call('GET', '/question-audio/'.School::$audio)->assertForbidden();
});

it('una grabación solo la oyen su autor y los docentes del curso', function (): void {
    Storage::fake('files');
    $this->app->instance(VirusScanner::class, new class implements VirusScanner
    {
        public function isClean(string $path): bool
        {
            return true;
        }
    });
    $id = $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, 'speak'))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $q = $this->school->call('GET', $path)->json('data.content.activity.questions.0.id');
    // Como lo graba un navegador: un WebM que, por fuera, parece un video
    $voice = "\x1A\x45\xDF\xA3\x9F\x42\x86\x81\x01\x42\xF7\x81\x01\x42\xF2\x81\x04\x42\xF3\x81\x08\x42\x82\x84webm\x42\x87\x81\x04\x42\x85\x81\x02".str_repeat("\0", 64);
    $upload = fn (string $content) => $this->school->call('POST', "$path/questions/$q/recording", ['file' => UploadedFile::fake()->createWithContent('voz.webm', $content)]);
    $upload('<html>no es voz</html>')->assertJsonValidationErrorFor('file');
    $file = $upload($voice)->assertCreated()->json('data.id');
    $this->school->call('GET', "/files/$file")->assertJsonPath('data.status', 'CLEAN');

    $send = fn (string $recording) => $this->school->call('POST', "$path/questions/$q", ['key' => (string) Str::uuid(), 'response' => ['recording' => $recording]]);
    foreach ([$this->school->file($this->beto, 'answer_recording'), School::$audio, (string) Str::uuid(), $this->school->file($this->ana, 'answer_recording', 'PENDING')] as $bad) {
        $send($bad)->assertJsonValidationErrorFor('response');
    }
    $send($file)->assertOk()->assertJsonPath('data.result.state', 'SENT')->assertJsonPath('data.percent', null);
    expect(School::db()->table('manual_reviews')->where('user_id', $this->ana)->count())->toBe(1);
    $upload($voice)->assertStatus(409);

    $listen = fn (string $who) => ($this->as)($who) ? $this->school->call('GET', "/recordings/$file") : null;
    $url = Str::after($this->school->call('GET', $path)->json('data.content.activity.questions.0.response.url'), '/api/v1');
    $this->school->call('GET', $url)->assertOk()->assertHeader('Content-Type', 'audio/webm');
    $listen('ana@ejemplo.test')->assertOk();
    $this->school->call('GET', Str::after($listen('docente@ejemplo.test')->assertOk()->json('data.url'), '/api/v1'))->assertOk();

    $listen('beto@ejemplo.test')->assertForbidden();
    $this->school->call('GET', $url)->assertForbidden();
    $this->school->call('GET', "/files/$file")->assertNotFound();
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    $listen('otro@ejemplo.test')->assertForbidden();
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $listen('admin@ejemplo.test')->assertForbidden();

    // Tampoco entra como material de un curso
    ($this->as)('otro@ejemplo.test');
    $mine = $this->school->call('POST', '/courses', ['title' => 'Mío'])->json('data');
    $this->school->call('POST', "/courses/{$mine['id']}/items", ['section_id' => $mine['sections'][0]['id'], 'type' => 'AUDIO', 'title' => 'x', 'file_id' => $file])->assertJsonValidationErrorFor('file_id');
});

it('una imagen entra a la biblioteca solo con autor, licencia y fuente', function (): void {
    Storage::fake(config('filesystems.files_disk'));
    $about = ['alt' => 'Un corazón', 'author' => 'Rosa Quispe', 'license' => 'CC_BY', 'source' => 'https://ejemplo.test/corazon'];
    $send = fn (array $over = [], ?UploadedFile $file = null) => $this->school->call('POST', '/images', [...$about, 'file' => $file ?? UploadedFile::fake()->image('corazon.png', 2400, 1200), ...$over]);
    foreach (['alt' => '', 'author' => ' ', 'license' => 'CC_BY_NC', 'source' => ''] as $field => $bad) {
        $send([$field => $bad])->assertJsonValidationErrorFor($field);
    }
    $send(file: UploadedFile::fake()->createWithContent('x.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>'))->assertJsonValidationErrorFor('file');
    expect(School::db()->table('files')->where('tenant_id', $this->school->tenant)->where('purpose', 'picture')->count())->toBe(1);

    $image = $send()->assertCreated()->assertJsonPath('data.license', 'CC_BY')->json('data');
    expect((float) $image['ratio'])->toBe(2.0);
    $file = School::db()->table('files')->where('id', $image['id'])->sole();
    $stored = getimagesizefromstring((string) Storage::disk($file->disk)->get($file->path));
    expect([$stored[0], $stored[1], $stored['mime']])->toBe([1600, 800, 'image/webp']);
    $this->school->call('GET', Str::after($image['url'], '/api/v1'))->assertOk()->assertHeader('content-type', 'image/webp');
    $send(['license' => 'OWN', 'source' => ''])->assertCreated()->assertJsonPath('data.source', 'Obra propia');

    // La base tampoco la acepta sin esos datos
    expect(fn () => School::db()->table('file_annotations')->where('file_id', $image['id'])->update(['source' => ' ']))->toThrow(QueryException::class);
});

it('la biblioteca es de todo el personal; cada imagen la cambia quien la subió o el administrador', function (): void {
    $id = School::$image;
    $about = ['alt' => 'Corazón abierto', 'author' => 'Rosa', 'license' => 'PUBLIC', 'source' => 'Atlas de 1918'];
    $this->school->person('TEACHER', 'otro@ejemplo.test');
    ($this->as)('otro@ejemplo.test');
    $this->school->call('GET', '/images?q=corazon')->assertJsonPath('meta.total', 0);
    $this->school->call('GET', '/images?q=CORAZÓN')->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.can_change', false);
    $this->school->call('PUT', "/images/$id", $about)->assertForbidden();
    $this->school->call('DELETE', "/images/$id")->assertForbidden();

    ($this->as)('docente@ejemplo.test');
    $this->school->call('PUT', "/images/$id", $about)->assertOk()->assertJsonPath('data.source', 'Atlas de 1918');
    ($this->as)('ana@ejemplo.test');
    $this->school->call('GET', '/images')->assertForbidden();

    $other = (new School($this))->asAdmin();
    $other->call('GET', '/images')->assertJsonPath('meta.total', 0);
    $other->call('PUT', "/images/$id", $about)->assertNotFound();
    $other->call('DELETE', "/images/$id")->assertNotFound();
});

it('una pregunta solo usa imágenes de la biblioteca, y las que usa no se borran', function (string $kind, string $field): void {
    $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind, ['publish' => false]))->assertCreated();
    $this->school->call('DELETE', '/images/'.School::$image)->assertJsonValidationErrorFor('image');

    foreach ([(string) Str::uuid(), $this->school->file($this->teacher), '00000000-0000-0000-0000-000000000000'] as $bad) {
        School::$image = $bad;
        $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind, ['publish' => false]))->assertJsonValidationErrorFor("content.$field");
    }
    // El dibujo de ejemplo solo se prueba
    $this->school->call('POST', '/questions/preview', [...question($this->topic, $kind), 'seed' => 5])->assertOk();

    $free = $this->school->picture($this->teacher);
    $this->school->call('DELETE', "/images/$free")->assertNoContent();
    expect(School::db()->table('files')->where('id', $free)->exists())->toBeFalse();
})->with([['board', 'elements.0.image'], ['hotspot', 'image'], ['compare_slider', 'before.image'], ['paused_scene', 'scenes.0.image'], ['branched_story', 'scenes.0.image'], ['branched_clinical', 'image']]);

it('al alumno le llega la imagen con su enlace y a quién se debe', function (): void {
    $ids = array_map(fn (string $kind): string => $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind))->json('data.id'), ['hotspot', 'compare_slider', 'branched_story']);
    [$course, $item] = activity($this->school, $ids, $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    [$touch, $compare, $story] = $this->school->call('GET', $path)->json('data.content.activity.questions');
    foreach ([$touch['prompt']['image'], $compare['prompt']['before']['image'], $compare['prompt']['after']['image'], $story['board']['image']] as $image) {
        expect($image)->toMatchArray(['alt' => 'Un corazón', 'author' => 'Rosa Quispe', 'license' => 'CC_BY', 'source' => 'https://ejemplo.test/corazon'])->and($image['url'])->toContain('signature=');
    }
    $option = idOf($story['board']['options'], 'Avisar');
    $next = $this->school->call('POST', "$path/questions/{$story['id']}/moves", ['turn' => 0, 'move' => ['option' => $option]])->assertOk()->json('data.board');
    $next = $this->school->call('POST', "$path/questions/{$story['id']}/moves", ['turn' => 1, 'move' => ['option' => idOf($next['options'], 'Salir')]])->assertJsonPath('data.result.state', 'CORRECT')->json('data.board');
    expect($next['image']['url'])->toBe($story['board']['image']['url']);

    // El enlace no le sirve a otro
    ($this->as)('beto@ejemplo.test');
    $this->school->call('GET', Str::after($touch['prompt']['image']['url'], '/api/v1'))->assertForbidden();
});
