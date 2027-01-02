<?php

declare(strict_types=1);

use App\Modules\Files\Application\DeleteUnusedFiles;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake('files');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajeno' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'carla' => 'STUDENT', 'fuera' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');

    /** Publica un curso con ese elemento y matricula a Ana, Beto y Carla. */
    $this->publish = function (string $type, array $shared, array $rule = []): void {
        $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
        $this->course = $course['id'];
        $this->section = $course['sections'][0]['id'];
        $this->item = $this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, 'type' => $type, 'title' => 'Participa', 'shared' => $shared, 'rule' => $rule])
            ->assertCreated()->json('data.sections.0.items.0.id');
        $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana, $this->beto, $this->carla]]);
        $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    };
    $this->edit = fn (array $shared): TestResponse => $this->school->call('PUT', "/items/{$this->item}", ['section_id' => $this->section, 'title' => 'Participa', 'shared' => $shared]);
    $this->at = fn (string $kind, string $method, string $path = '', array $data = []): TestResponse => $this->school->call($method, "/courses/{$this->course}/$kind/{$this->item}$path", $data);
    $this->progress = fn (): int => $this->school->call('GET', "/learn/courses/{$this->course}")->json('data.progress');
    $this->draft = fn (): array => $this->school->call('GET', "/courses/{$this->course}")->json('data.sections.0.items.0.shared');
});

it('en todos participan solo los matriculados y su docente', function (string $type, string $kind, array $shared): void {
    ($this->publish)($type, $shared);
    ($this->at)($kind, 'GET')->assertOk();
    foreach (['fuera' => 404, 'ajeno' => 403, 'ana' => 200] as $who => $status) {
        ($this->as)($who);
        ($this->at)($kind, 'GET')->assertStatus($status);
    }
    // Lo que se abre es su propia pantalla: por el curso no llega nada
    $this->school->call('GET', "/learn/courses/{$this->course}/items/{$this->item}")->assertOk()->assertJsonPath('data.content', []);
    foreach (['forum', 'wall', 'choice', 'survey', 'glossary', 'class'] as $other) {
        $other === $kind || ($this->at)($other, 'GET')->assertNotFound();
    }
})->with([
    'foro' => ['FORUM', 'forum', ['text' => '', 'attach' => true]],
    'muro' => ['WALL', 'wall', ['text' => '', 'review' => true]],
    'glosario' => ['GLOSSARY', 'glossary', ['text' => '', 'review' => true, 'learners_add' => true]],
    'elección' => ['CHOICE', 'choice', ['text' => '¿Cuál?', 'results' => 'AFTER', 'options' => [['label' => 'A'], ['label' => 'B']]]],
    'encuesta' => ['SURVEY', 'survey', ['text' => '', 'anonymous' => true, 'questions' => [['kind' => 'TEXT', 'text' => '¿Qué tal?', 'required' => true]]]],
    'clase' => ['LIVE', 'class', ['text' => '', 'url' => 'https://meet.google.com/abc-defg-hij', 'starts_at' => '2030-01-01T10:00:00Z', 'minutes' => 60, 'cancelled' => false]],
]);

it('un tema del foro se publica una vez, se responde, se corrige y el docente lo modera', function (): void {
    ($this->publish)('FORUM', ['text' => 'Conversen', 'attach' => true]);
    ($this->as)('ana');
    $file = ($this->at)('forum', 'POST', '/files', ['file' => UploadedFile::fake()->image('foto.jpg', 300, 200)])->assertCreated()->json('data.id');
    $topic = (string) Str::uuid();
    $data = ['key' => $topic, 'title' => 'Duda', 'body' => '¿Cómo se hace?', 'file_ids' => [$file]];
    ($this->at)('forum', 'POST', '', [...$data, 'body' => ' '])->assertJsonValidationErrorFor('body');
    ($this->at)('forum', 'POST', '', $data)->assertCreated()->assertJsonPath('data.files.0.name', 'foto.webp')->assertJsonPath('data.author', ['name' => 'Ana Prueba', 'staff' => false, 'me' => true]);
    ($this->at)('forum', 'POST', '', $data)->assertCreated();
    ($this->at)('forum', 'GET')->assertJsonCount(1, 'data.topics');
    expect(($this->progress)())->toBe(100);
    ($this->at)('forum', 'PUT', "/$topic", ['title' => 'Duda 2', 'body' => 'Corregido'])->assertJsonPath('data.edited', true)->assertJsonPath('data.title', 'Duda 2');
    ($this->at)('forum', 'PUT', "/$topic/state", ['pinned' => true])->assertForbidden();

    ($this->as)('beto');
    ($this->at)('forum', 'POST', '', $data)->assertConflict();
    ($this->at)('forum', 'POST', '', [...$data, 'key' => (string) Str::uuid()])->assertJsonValidationErrorFor('file_ids');
    ($this->at)('forum', 'PUT', "/$topic", ['title' => 'x', 'body' => 'x'])->assertForbidden();
    $reply = (string) Str::uuid();
    foreach ([1, 2] as $_) {
        ($this->at)('forum', 'POST', "/$topic/replies", ['key' => $reply, 'body' => 'Así'])->assertCreated()->assertJsonCount(1, 'data.replies');
    }
    ($this->at)('forum', 'PUT', "/$topic/like", ['on' => true]);
    ($this->at)('forum', 'PUT', "/$topic/like", ['on' => true])->assertJsonPath('data.likes', 1);

    ($this->as)('docente');
    ($this->at)('forum', 'POST', "/$topic/replies", ['key' => (string) Str::uuid(), 'body' => 'Bien'])->assertJsonPath('data.replies.1.author.staff', true);
    ($this->at)('forum', 'PUT', "/$topic/replies/$reply/state", ['hidden' => true])->assertJsonPath('data.replies.0.hidden', true);
    ($this->at)('forum', 'PUT', "/$topic/state", ['locked' => true, 'pinned' => true])->assertJsonPath('data.locked', true);

    ($this->as)('ana');
    ($this->at)('forum', 'GET', "/$topic")->assertJsonCount(1, 'data.replies')->assertJsonPath('data.open', false);
    ($this->at)('forum', 'POST', "/$topic/replies", ['key' => (string) Str::uuid(), 'body' => 'Más'])->assertConflict();
    ($this->as)('docente');
    ($this->at)('forum', 'PUT', "/$topic/state", ['locked' => false, 'hidden' => true])->assertOk();
    $this->school->call('DELETE', "/items/{$this->item}");
    ($this->as)('ana');
    ($this->at)('forum', 'GET', "/$topic")->assertNotFound();
});

it('pasada la media hora ya no se corrige un mensaje, y no se escriben más de diez por minuto', function (): void {
    ($this->publish)('FORUM', ['text' => '', 'attach' => false]);
    ($this->as)('ana');
    $topic = (string) Str::uuid();
    ($this->at)('forum', 'POST', '/files', ['file' => UploadedFile::fake()->image('a.jpg')])->assertForbidden();
    ($this->at)('forum', 'POST', '', ['key' => $topic, 'title' => 'T', 'body' => 'x', 'file_ids' => []])->assertCreated();
    $status = 0;
    for ($i = 0; $i < 10; $i++) {
        $status = ($this->at)('forum', 'POST', "/$topic/replies", ['key' => (string) Str::uuid(), 'body' => 'x'])->status();
    }
    expect($status)->toBe(429);
    School::db()->table('forum_topics')->where('id', $topic)->update(['created_at' => now()->subMinutes(31)]);
    ($this->at)('forum', 'PUT', "/$topic", ['title' => 'T', 'body' => 'y'])->assertConflict()->assertJsonPath('code', 'TOO_LATE');
});

it('en un muro con revisión, lo del alumno espera al docente', function (): void {
    ($this->publish)('WALL', ['text' => '', 'review' => true]);
    ($this->as)('ana');
    $post = (string) Str::uuid();
    ($this->at)('wall', 'POST', '', ['key' => $post, 'body' => '', 'file_ids' => []])->assertJsonValidationErrorFor('body');
    ($this->at)('wall', 'POST', '', ['key' => $post, 'body' => 'Mi foto', 'file_ids' => [], 'status' => 'PUBLISHED'])->assertNoContent();
    ($this->at)('wall', 'GET')->assertJsonPath('data.posts.0.pending', true);
    ($this->at)('wall', 'POST', "/$post/approve")->assertForbidden();
    ($this->as)('beto');
    ($this->at)('wall', 'GET')->assertJsonCount(0, 'data.posts');
    ($this->at)('wall', 'PUT', "/$post/like", ['on' => true])->assertNotFound();

    ($this->as)('docente');
    expect(($this->draft)()['waiting'])->toBe(1);
    ($this->at)('wall', 'POST', "/$post/approve")->assertNoContent();
    ($this->as)('beto');
    ($this->at)('wall', 'PUT', "/$post/like", ['on' => true])->assertNoContent();
    ($this->at)('wall', 'GET')->assertJsonPath('data.posts.0.likes', 1)->assertJsonPath('data.posts.0.can_delete', false);
    ($this->at)('wall', 'DELETE', "/$post")->assertNotFound();
    ($this->as)('ana');
    ($this->at)('wall', 'DELETE', "/$post")->assertNoContent();
});

it('una palabra del glosario no se repite, y donde solo escribe el docente basta con leer', function (): void {
    $settings = ['text' => '', 'review' => true, 'learners_add' => true];
    ($this->publish)('GLOSSARY', $settings);
    ($this->as)('ana');
    $add = fn (string $term): TestResponse => ($this->at)('glossary', 'POST', '', ['key' => (string) Str::uuid(), 'term' => $term, 'meaning' => 'Parte de un todo']);
    $add('Fracción')->assertNoContent();
    ($this->as)('beto');
    $add('  fracción ')->assertJsonValidationErrorFor('term');
    ($this->at)('glossary', 'GET')->assertJsonCount(0, 'data.entries');
    ($this->as)('docente');
    $entry = ($this->at)('glossary', 'GET')->json('data.entries.0.id');
    ($this->at)('glossary', 'POST', "/$entry/approve")->assertNoContent();
    ($this->edit)([...$settings, 'learners_add' => false])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();

    ($this->as)('carla');
    ($this->at)('glossary', 'GET')->assertJsonPath('data.entries.0.term', 'Fracción')->assertJsonPath('data.can_add', false);
    expect(($this->progress)())->toBe(100);
    $add('Otra')->assertConflict();
});

it('hay un voto por persona aunque se repita la petición, y el cupo se respeta', function (): void {
    $settings = ['text' => '¿Qué tema?', 'results' => 'AFTER', 'options' => [['label' => 'Agua', 'capacity' => 1], ['label' => 'Aire', 'capacity' => null]]];
    ($this->publish)('CHOICE', $settings);
    ($this->as)('ana');
    [$water, $air] = ($this->at)('choice', 'GET')->assertJsonPath('data.options.0.votes', null)->json('data.options.*.id');
    $vote = fn (string $option): TestResponse => ($this->at)('choice', 'PUT', '', ['option_id' => $option]);
    $vote((string) Str::uuid())->assertNotFound();
    foreach ([1, 2, 3] as $_) {
        $vote($water)->assertOk()->assertJsonPath('data.mine', $water)->assertJsonPath('data.options.0.votes', 1);
    }
    expect(School::db()->table('choice_votes')->where('activity_id', $this->item)->count())->toBe(1)->and(($this->progress)())->toBe(100);

    ($this->as)('beto');
    ($this->at)('choice', 'GET')->assertJsonPath('data.options.0.full', true)->assertJsonPath('data.options.0.votes', null);
    $vote($water)->assertConflict()->assertJsonPath('code', 'OPTION_FULL');
    ($this->as)('ana');
    $vote($air)->assertJsonPath('data.mine', $air);
    ($this->as)('beto');
    $vote($water)->assertOk();
    ($this->as)('fuera');
    $vote($air)->assertNotFound();

    ($this->as)('docente');
    ($this->at)('choice', 'GET')->assertJsonPath('data.options.1.voters', ['Ana Prueba']);
    $vote($air)->assertForbidden();
    // Quitar una opción votada borraría votos: se dice al publicar
    ($this->edit)([...$settings, 'options' => [['id' => $water, 'label' => 'Agua dulce', 'capacity' => 1], ['label' => 'Tierra']]])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk()->assertJsonPath('data.problem', fn (string $why): bool => str_contains($why, 'ya tiene'));
    // Al volver a escribirla es la misma opción, con sus votos
    ($this->edit)([...$settings, 'options' => [['label' => 'aire'], ['id' => $water, 'label' => 'Agua dulce', 'capacity' => 1]]])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    ($this->at)('choice', 'GET')->assertJsonPath('data.options.0.id', $air)->assertJsonPath('data.options.0.votes', 1)->assertJsonPath('data.options.1.label', 'Agua dulce')->assertJsonPath('data.options.1.votes', 1);
    $this->school->call('DELETE', "/items/{$this->item}")->assertJsonValidationErrorFor('item');
});

it('una encuesta anónima se responde una vez y no dice de quién es', function (): void {
    $settings = ['text' => '', 'anonymous' => true, 'questions' => [
        ['kind' => 'ONE', 'text' => '¿Te gustó?', 'required' => true, 'options' => [['text' => 'Sí'], ['text' => 'No']]],
        ['kind' => 'SCALE', 'text' => 'Del 1 al 5', 'required' => true], ['kind' => 'TEXT', 'text' => '¿Algo más?', 'required' => false]]];
    ($this->publish)('SURVEY', $settings);
    ($this->as)('ana');
    [$one, $scale, $text] = $questions = ($this->at)('survey', 'GET')->assertJsonMissingPath('data.results')->json('data.questions');
    $answers = [$one['id'] => $one['options'][0]['id'], $scale['id'] => 4, $text['id'] => 'Gracias'];
    ($this->at)('survey', 'POST', '', ['answers' => [$one['id'] => 'otra', $scale['id'] => 9]])->assertJsonValidationErrors(["answers.{$one['id']}", "answers.{$scale['id']}"]);
    foreach ([1, 2] as $_) {
        ($this->at)('survey', 'POST', '', ['answers' => $answers])->assertOk()->assertJsonPath('data.answered', true);
    }
    expect(School::db()->table('survey_responses')->where('activity_id', $this->item)->pluck('user_id')->all())->toBe([null]);

    ($this->as)('docente');
    ($this->at)('survey', 'GET')->assertJsonPath('data.answered', 1)->assertJsonPath('data.waiting', 1)->assertJsonPath('data.results', []);
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->school->person('STUDENT', 'dora@ejemplo.test'), $this->school->person('STUDENT', 'elsa@ejemplo.test')]]);
    foreach (['beto', 'carla', 'dora', 'elsa'] as $who) {
        ($this->as)($who);
        ($this->at)('survey', 'POST', '', ['answers' => $answers])->assertOk();
    }
    ($this->as)('docente');
    ($this->at)('survey', 'GET')->assertJsonPath('data.results.0.counts', [5, 0])->assertJsonPath('data.results.1.average', 4)->assertJsonPath('data.results.2.texts.0', ['text' => 'Gracias', 'name' => null])->assertJsonPath('data.students', 5);

    // Guardar sin tocar las preguntas y publicar otra vez sí se puede
    ($this->edit)([...$settings, 'text' => 'Hola', 'questions' => $questions])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    $questions[0]['text'] = '¿No te gustó?';
    ($this->edit)([...$settings, 'questions' => $questions])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk()->assertJsonPath('data.problem', fn (string $why): bool => str_contains($why, 'ya tiene'));
});

it('una encuesta anónima se muestra de 5 en 5, y completa cuando cierra', function (): void {
    ($this->publish)('SURVEY', ['text' => '', 'anonymous' => true, 'questions' => [['kind' => 'TEXT', 'text' => '¿Qué tal?', 'required' => true]]], ['closes_at' => now()->addHour()->toIso8601String()]);
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->fuera, $this->school->person('STUDENT', 'dora@ejemplo.test'), $this->school->person('STUDENT', 'elsa@ejemplo.test')]]);
    ($this->as)('ana');
    $question = ($this->at)('survey', 'GET')->json('data.questions.0.id');
    foreach (['ana', 'beto', 'carla', 'fuera', 'dora', 'elsa'] as $who) {
        ($this->as)($who);
        ($this->at)('survey', 'POST', '', ['answers' => [$question => "De $who"]])->assertOk();
    }
    ($this->as)('docente');
    ($this->at)('survey', 'GET')->assertJsonPath('data.answered', 6)->assertJsonPath('data.waiting', 1)->assertJsonCount(5, 'data.results.0.texts')->assertDontSee('De elsa');
    $this->travel(61)->minutes();
    ($this->at)('survey', 'GET')->assertJsonPath('data.waiting', 0)->assertJsonCount(6, 'data.results.0.texts');
});

it('lo que ya cerró se puede ver, pero no cambiar', function (): void {
    ($this->publish)('CHOICE', ['text' => '¿Cuál?', 'results' => 'NEVER', 'options' => [['label' => 'A'], ['label' => 'B']]], ['closes_at' => now()->addHour()->toIso8601String()]);
    ($this->as)('ana');
    $option = ($this->at)('choice', 'GET')->json('data.options.0.id');
    ($this->at)('choice', 'PUT', '', ['option_id' => $option])->assertJsonPath('data.options.0.votes', null);
    $this->travel(2)->hours();
    ($this->at)('choice', 'GET')->assertOk()->assertJsonPath('data.open', false);
    ($this->at)('choice', 'PUT', '', ['option_id' => $option])->assertConflict()->assertJsonPath('code', 'ITEM_CLOSED');
});

it('el enlace de la clase solo sale al entrar, a su hora y para quien está en el curso', function (): void {
    $link = 'https://us02web.zoom.us/j/123?pwd=SECRETO';
    $settings = ['text' => 'Repaso', 'url' => $link, 'starts_at' => now()->addHour()->toIso8601String(), 'minutes' => 60, 'recording_url' => null, 'cancelled' => false];
    ($this->publish)('LIVE', $settings);
    expect(School::db()->table('course_versions')->where('course_id', $this->course)->value('snapshot'))->not->toContain('SECRETO');

    ($this->as)('ana');
    $body = ($this->at)('class', 'GET')->assertOk()->assertJsonPath('data.provider', 'ZOOM')->assertJsonPath('data.state', 'SOON')->getContent();
    expect($body)->not->toContain('zoom.us')->not->toContain('SECRETO');
    ($this->at)('class', 'GET', '/join')->assertConflict()->assertJsonPath('code', 'CLASS_NOT_OPEN');
    $this->travel(55)->minutes();
    foreach ([1, 2] as $_) {
        ($this->at)('class', 'GET', '/join')->assertRedirect($link)->assertHeader('Referrer-Policy', 'no-referrer');
    }
    expect(($this->progress)())->toBe(100)->and(School::db()->table('class_session_joins')->where('user_id', $this->ana)->count())->toBe(1);
    foreach (['fuera' => 404, 'ajeno' => 403] as $who => $status) {
        ($this->as)($who);
        expect(($this->at)('class', 'GET', '/join')->assertStatus($status)->getContent())->not->toContain('SECRETO');
    }

    ($this->as)('docente');
    ($this->at)('class', 'GET')->assertJsonPath('data.joined.0.name', 'Ana Prueba');
    // Los cambios de una clase valen sin publicar
    ($this->edit)([...$settings, 'recording_url' => 'https://ejemplo.test/grabacion'])->assertOk();
    $this->travel(4)->hours();
    ($this->as)('beto');
    ($this->at)('class', 'GET', '/join')->assertConflict()->assertJsonPath('code', 'CLASS_ENDED');
    ($this->at)('class', 'GET', '/recording')->assertRedirect('https://ejemplo.test/grabacion');
    expect(($this->progress)())->toBe(100);
    ($this->as)('docente');
    ($this->edit)([...$settings, 'cancelled' => true])->assertOk();
    ($this->as)('carla');
    ($this->at)('class', 'GET', '/join')->assertConflict()->assertJsonPath('code', 'CLASS_CANCELLED');
    ($this->at)('class', 'GET')->assertJsonPath('data.cancelled', true);
    expect(($this->progress)())->toBe(100);
});

describe('video', function (): void {
    beforeEach(function (): void {
        $bank = $this->school->call('GET', '/bank')->json('data.id');
        $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'U', 'title' => 'T'])->json('topic_id');
        $this->ask = fn (string $kind = 'single'): string => $this->school->call('POST', "/banks/$bank/questions", question($topic, $kind))->assertCreated()->json('data.id');
        $this->pause = fn (int $at, ?string $question = null, bool $required = true): array => $question === null
            ? ['at' => $at, 'kind' => 'NOTE', 'text' => 'Fíjate en esto', 'required' => false] : ['at' => $at, 'kind' => 'QUESTION', 'question_id' => $question, 'required' => $required, 'rewind' => $at - 5];
        $this->video = fn (array ...$pauses): array => ['text' => '', 'url' => 'https://youtu.be/dQw4w9WgXcQ', 'no_skip' => true, 'duration' => 60, 'pauses' => $pauses];
        $this->answer = fn (array $pause, string $text, ?string $key = null): TestResponse => ($this->at)('video', 'POST', "/pauses/{$pause['id']}", ['key' => $key ?? (string) Str::uuid(),
            'response' => ['selected' => idOf($pause['question']['prompt']['options'], $text)]]);
        $this->reach = fn (int $second, bool $ended = false): TestResponse => ($this->at)('video', 'PUT', '/progress', ['second' => $second, 'ended' => $ended]);
    });

    it('la respuesta de una pausa no llega al navegador, y las obligatorias van en orden', function (): void {
        ($this->publish)('VIDEO', ($this->video)(($this->pause)(40, ($this->ask)()), ($this->pause)(10, ($this->ask)()), ($this->pause)(20)));
        ($this->as)('ana');
        $response = ($this->at)('video', 'GET')->assertOk()->assertJsonPath('data.source.ref', 'dQw4w9WgXcQ')->assertJsonPath('data.pauses.*.at', [10, 20, 40]);
        expect($response->getContent())->not->toContain(EXPLANATION)->not->toContain(HINT)->not->toContain('correct');
        [$first, $note, $last] = $response->json('data.pauses');
        expect($note['question'])->toBeNull();

        ($this->reach)(60, true)->assertJsonPath('data.done', false);
        expect(School::db()->table('video_progress')->where('activity_id', $this->item)->value('max_second'))->toBe(10);
        ($this->answer)($last, 'Lima')->assertConflict()->assertJsonPath('code', 'PAUSE_PENDING');
        ($this->at)('video', 'POST', "/pauses/{$note['id']}", ['key' => (string) Str::uuid(), 'response' => []])->assertNotFound();
        $key = (string) Str::uuid();
        $wrong = ($this->answer)($first, 'Cusco', $key)->assertOk();
        expect($wrong->getContent())->not->toContain(EXPLANATION);
        expect(($this->answer)($first, 'Cusco', $key)->json())->toEqual($wrong->json());
        ($this->answer)($first, 'Lima')->assertOk()->assertSee(EXPLANATION);
        ($this->answer)($last, 'Lima')->assertOk()->assertJsonPath('data.done', false);
        expect(($this->progress)())->toBe(0);
        ($this->reach)(60, true)->assertJsonPath('data.done', true);
        expect(($this->progress)())->toBe(100);
        ($this->at)('video', 'GET')->assertJsonPath('data.last', 0)->assertJsonPath('data.max', 60)->assertJsonPath('data.ended', true);
    });

    it('una pregunta que se agrega después se suma, y lo respondido sigue ahí', function (): void {
        $one = ($this->pause)(10, ($this->ask)());
        ($this->publish)('VIDEO', ($this->video)($one));
        ($this->as)('ana');
        ($this->answer)(($this->at)('video', 'GET')->json('data.pauses.0'), 'Lima')->assertOk();
        ($this->as)('docente');
        $this->school->call('DELETE', "/items/{$this->item}")->assertJsonValidationErrorFor('item');
        ($this->edit)(($this->video)($one, ($this->pause)(30, ($this->ask)())))->assertOk();
        $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
        ($this->as)('ana');
        $pauses = ($this->at)('video', 'GET')->json('data.pauses');
        expect(array_map(fn (array $p): bool => $p['question']['closed'] ?? $p['question']['result'] !== null, $pauses))->toBe([true, false]);
        ($this->answer)($pauses[1], 'Lima')->assertOk();
    });

    it('un video sin preguntas se termina al llegar al final', function (): void {
        ($this->publish)('VIDEO', ($this->video)());
        ($this->as)('ana');
        ($this->reach)(30)->assertJsonPath('data.done', false);
        ($this->at)('video', 'GET')->assertJsonPath('data.last', 30);
        ($this->reach)(60, true)->assertJsonPath('data.done', true);
        ($this->as)('fuera');
        ($this->reach)(60, true)->assertNotFound();
    });

    it('un video que pide nota se completa al llegar a ella, y sus preguntas se pueden responder otra vez', function (): void {
        $rule = ['visible' => true, 'required' => true, 'completion' => 'PASS', 'min_percent' => 70, 'opens_at' => null, 'closes_at' => null, 'after' => null];
        ($this->publish)('VIDEO', ($this->video)(($this->pause)(10, ($this->ask)()), ($this->pause)(20, ($this->ask)())), $rule);
        $video = $this->item;
        $next = collect($this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, 'type' => 'TEXT', 'title' => 'Después', 'text' => 'x',
            'rule' => [...$rule, 'completion' => 'VIEW', 'min_percent' => null, 'conditions' => ['join' => 'ALL', 'list' => [['kind' => 'GRADE', 'item' => $video, 'min' => 70]]]]])->assertCreated()->json('data.sections.0.items'))->firstWhere('title', 'Después')['id'];
        $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
        ($this->as)('ana');
        // La primera se falla hasta que se cierra
        [$first, $second] = ($this->at)('video', 'GET')->assertJsonPath('data.pass.got', null)->json('data.pauses');
        for ($i = 0; $i < 5 && ($this->answer)($first, 'Cusco')->json('data.result.state') === 'RETRY'; $i++);
        ($this->answer)($second, 'Lima')->assertOk();
        ($this->reach)(60, true)->assertJsonPath('data.done', false);
        expect(($this->progress)())->toBe(0)->and(($this->at)('video', 'GET')->json('data.pass'))->toEqual(['needed' => 70, 'got' => 50]);
        $this->school->call('GET', "/learn/courses/{$this->course}/items/$next")->assertStatus(423);

        $pauses = ($this->at)('video', 'POST', '/again')->assertOk()->json('data.pauses');
        expect($pauses[0]['question']['result'])->toBeNull();
        ($this->answer)($pauses[0], 'Lima')->assertOk()->assertJsonPath('data.done', false);
        ($this->answer)($pauses[1], 'Lima')->assertOk()->assertJsonPath('data.done', true);
        // Ya llegó: no se empieza otro
        expect(($this->at)('video', 'POST', '/again')->json('data.pauses.0.question.result'))->not->toBeNull();
        $this->school->call('GET', "/learn/courses/{$this->course}/items/$next")->assertOk();
    });

    it('sin preguntas, un video no puede pedir nota', function (): void {
        ($this->publish)('VIDEO', ($this->video)());
        $this->school->call('PUT', "/items/{$this->item}", ['section_id' => $this->section, 'title' => 'Participa', 'shared' => ($this->video)(), 'rule' => ['completion' => 'PASS']])->assertJsonValidationErrorFor('rule.completion');
    });

    it('explica qué está mal al armarlo', function (): void {
        $question = ($this->ask)();
        ($this->publish)('VIDEO', ($this->video)(($this->pause)(10, $question)));
        foreach (['https://www.youtube.com/@canal', 'http://youtu.be/dQw4w9WgXcQ', 'https://ejemplo.test/pagina', 'javascript:alert(1)'] as $url) {
            ($this->edit)([...($this->video)(), 'url' => $url])->assertJsonValidationErrorFor('shared.url');
        }
        ($this->edit)(($this->video)(($this->pause)(10), ($this->pause)(10)))->assertJsonValidationErrorFor('shared.pauses.0.at');
        ($this->edit)(($this->video)(($this->pause)(10, $question), ($this->pause)(20, $question)))->assertJsonValidationErrorFor('shared.pauses.0.question_id');
        ($this->edit)(($this->video)(($this->pause)(10, ($this->ask)('memory_pairs'))))->assertJsonValidationErrorFor('shared.pauses.0.question_id');
        ($this->edit)(($this->video)([...($this->pause)(10, $question), 'rewind' => 12]))->assertJsonValidationErrorFor('shared.pauses.0.rewind');
        // Archivarla la quitaría del video: el banco dice dónde se usa
        $this->school->call('DELETE', "/questions/$question")->assertUnprocessable()->assertSee('Participa');
    });
});

it('un alumno no llena el disco de todos, y lo que nadie publicó se borra solo', function (): void {
    ($this->publish)('WALL', ['text' => '', 'review' => false]);
    ($this->as)('ana');
    $send = fn () => ($this->at)('wall', 'POST', '/files', ['file' => UploadedFile::fake()->createWithContent('a.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n")]);
    $lost = $send()->assertCreated()->json('data.id');
    $kept = $send()->json('data.id');
    ($this->at)('wall', 'POST', '', ['key' => (string) Str::uuid(), 'body' => 'Hola', 'file_ids' => [$kept]])->assertSuccessful();

    config(['filesystems.quota.student_day_mb' => 0]);
    $send()->assertJsonValidationErrorFor('file');
    config(['filesystems.quota.student_day_mb' => 300, 'filesystems.quota.institution_gb' => 0]);
    $extra = $send()->assertCreated()->json('data.id');   // el techo del servidor no rechaza lo de un alumno
    School::db()->table('files')->where('id', $extra)->delete();

    $paths = School::db()->table('files')->whereIn('id', [$lost, $kept])->pluck('path', 'id');
    dispatch_sync(new DeleteUnusedFiles);
    Storage::disk('files')->assertExists($paths[$lost]);
    School::db()->table('files')->whereIn('id', [$lost, $kept])->update(['created_at' => now()->subDays(3)]);
    dispatch_sync(new DeleteUnusedFiles);
    Storage::disk('files')->assertMissing($paths[$lost])->assertExists($paths[$kept]);
    expect(School::db()->table('files')->whereIn('id', [$lost, $kept])->pluck('id')->all())->toBe([$kept]);
});
