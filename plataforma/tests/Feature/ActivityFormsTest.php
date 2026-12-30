<?php

declare(strict_types=1);

use App\Shared\Files\SheetReader;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake('files');
    $this->school = new School($this);
    foreach (['docente' => 'TEACHER', 'ajeno' => 'TEACHER', 'ana' => 'STUDENT', 'beto' => 'STUDENT', 'carla' => 'STUDENT', 'dora' => 'STUDENT', 'elsa' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data');
    $this->course = $course['id'];
    $this->section = $course['sections'][0]['id'];

    $this->add = fn (string $type, array $shared, array $rule = [], array $more = []): TestResponse => $this->school->call('POST', "/courses/{$this->course}/items",
        ['section_id' => $this->section, 'type' => $type, 'title' => 'Participa', ...(in_array($type, ['TEXT', 'DOCUMENT', 'BOOK'], true) ? $shared : ['shared' => $shared]), 'rule' => $rule, ...$more]);
    $this->publish = function (string $type, array $shared, array $rule = []): void {
        $this->item = collect(($this->add)($type, $shared, $rule)->assertCreated()->json('data.sections.0.items'))->last()['id'];
        $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana, $this->beto, $this->carla, $this->dora, $this->elsa]]);
        $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    };
    $this->edit = fn (array $shared): TestResponse => $this->school->call('PUT', "/items/{$this->item}", ['section_id' => $this->section, 'title' => 'Participa', 'shared' => $shared]);
    $this->at = fn (string $kind, string $method, string $path = '', array $data = []): TestResponse => $this->school->call($method, "/courses/{$this->course}/$kind/{$this->item}$path", $data);
    $this->progress = fn (): int => $this->school->call('GET', "/learn/courses/{$this->course}")->json('data.progress');
    $this->upload = fn (string $path, string $name, string $bytes): TestResponse => $this->school->call('POST', "/courses/{$this->course}/form-files/$path", ['file' => UploadedFile::fake()->createWithContent($name, $bytes)]);
});

it('en un foro de una sola conversación se escribe antes de leer y se termina al responderle a otro', function (): void {
    ($this->publish)('FORUM', ['text' => 'Preséntate', 'attach' => false, 'mode' => 'ONE', 'first' => true, 'complete' => 'BOTH']);
    ($this->as)('ana');
    $first = (string) Str::uuid();
    ($this->at)('forum', 'POST', '', ['key' => $first, 'body' => 'Soy Ana', 'file_ids' => []])->assertCreated()->assertJsonPath('data.title', null);
    ($this->at)('forum', 'GET')->assertJsonPath('data.topics.0.body', 'Soy Ana');
    expect(($this->progress)())->toBe(0);

    ($this->as)('beto');
    ($this->at)('forum', 'GET')->assertJsonPath('data.must_post', true)->assertJsonPath('data.topics', [])->assertDontSee('Soy Ana');
    ($this->at)('forum', 'GET', "/$first")->assertJsonPath('code', 'POST_FIRST')->assertDontSee('Soy Ana');
    ($this->at)('forum', 'POST', "/$first/replies", ['key' => (string) Str::uuid(), 'body' => 'Hola'])->assertJsonPath('code', 'POST_FIRST');
    ($this->at)('forum', 'POST', '', ['key' => (string) Str::uuid(), 'body' => 'Soy Beto', 'file_ids' => []])->assertCreated();
    ($this->at)('forum', 'GET')->assertJsonPath('data.must_post', false)->assertJsonCount(2, 'data.topics');
    expect(($this->progress)())->toBe(0);
    ($this->at)('forum', 'POST', "/$first/replies", ['key' => (string) Str::uuid(), 'body' => 'Hola, Ana'])->assertCreated();
    expect(($this->progress)())->toBe(100);
});

it('en un foro de preguntas, quien preguntó o su docente marca la respuesta que resolvió', function (): void {
    ($this->publish)('FORUM', ['text' => '', 'attach' => true, 'mode' => 'QA']);
    ($this->as)('ana');
    $topic = (string) Str::uuid();
    ($this->at)('forum', 'POST', '', ['key' => $topic, 'body' => 'Sin título', 'file_ids' => []])->assertJsonValidationErrorFor('title');
    ($this->at)('forum', 'POST', '', ['key' => $topic, 'title' => 'Duda', 'body' => '¿Cómo?', 'file_ids' => []])->assertCreated();
    ($this->as)('beto');
    $reply = (string) Str::uuid();
    ($this->at)('forum', 'POST', "/$topic/replies", ['key' => $reply, 'body' => 'Así'])->assertCreated()->assertJsonPath('data.can_solve', false);
    ($this->at)('forum', 'PUT', "/$topic/answer", ['reply' => $reply])->assertForbidden();
    ($this->as)('ana');
    ($this->at)('forum', 'PUT', "/$topic/answer", ['reply' => (string) Str::uuid()])->assertNotFound();
    ($this->at)('forum', 'PUT', "/$topic/answer", ['reply' => $reply])->assertOk()->assertJsonPath('data.answer', $reply);
    ($this->at)('forum', 'GET')->assertJsonPath('data.topics.0.solved', true);
    ($this->as)('docente');
    ($this->at)('forum', 'PUT', "/$topic/answer", ['reply' => null])->assertOk()->assertJsonPath('data.answer', null);
});

it('un muro lleva columnas y comentarios, y sin ellos nadie comenta ni da me gusta', function (): void {
    $settings = ['text' => '', 'review' => true, 'social' => true, 'columns' => [['label' => 'Antes'], ['label' => 'Después']]];
    ($this->publish)('WALL', $settings);
    ($this->as)('ana');
    [$before, $after] = ($this->at)('wall', 'GET')->json('data.columns');
    $post = (string) Str::uuid();
    ($this->at)('wall', 'POST', '', ['key' => $post, 'body' => 'Mi foto', 'column_id' => (string) Str::uuid(), 'file_ids' => []])->assertJsonValidationErrorFor('column_id');
    ($this->at)('wall', 'POST', '', ['key' => $post, 'body' => 'Mi foto', 'column_id' => $after['id'], 'file_ids' => []])->assertNoContent();
    ($this->at)('wall', 'GET')->assertJsonPath('data.posts.0.column', $after['id']);

    // En espera, nadie más la ve ni la comenta
    ($this->as)('beto');
    ($this->at)('wall', 'POST', "/$post/comments", ['key' => (string) Str::uuid(), 'body' => 'Qué bien'])->assertNotFound();
    ($this->as)('docente');
    ($this->at)('wall', 'POST', "/$post/approve")->assertNoContent();
    ($this->as)('beto');
    $comment = (string) Str::uuid();
    foreach ([1, 2] as $_) {
        ($this->at)('wall', 'POST', "/$post/comments", ['key' => $comment, 'body' => 'Qué bien'])->assertCreated()->assertJsonCount(1, 'data.comments');
    }
    ($this->as)('ana');
    ($this->at)('wall', 'GET')->assertJsonPath('data.posts.0.comments', 1);
    ($this->at)('wall', 'DELETE', "/$post/comments/$comment")->assertNotFound();
    ($this->as)('docente');
    ($this->at)('wall', 'DELETE', "/$post/comments/$comment")->assertOk()->assertJsonPath('data.comments', []);

    ($this->edit)([...$settings, 'social' => false, 'columns' => [['id' => $before['id'], 'label' => 'Primero']]])->assertOk()->assertJsonPath('data.sections.0.items.0.shared.columns.0.id', $before['id']);
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    ($this->as)('beto');
    ($this->at)('wall', 'PUT', "/$post/like", ['on' => true])->assertNotFound();
    ($this->at)('wall', 'POST', "/$post/comments", ['key' => (string) Str::uuid(), 'body' => 'x'])->assertNotFound();
});

it('se comenta solo donde el docente lo permite, y cada quien borra lo suyo', function (): void {
    ($this->publish)('TEXT', ['text' => 'Lean esto'], ['comments' => true]);
    $open = $this->item;
    ($this->publish)('TEXT', ['text' => 'Y esto']);
    ($this->as)('ana');
    ($this->at)('comments', 'GET')->assertNotFound();
    $this->item = $open;
    $this->school->call('GET', "/learn/courses/{$this->course}/items/{$this->item}")->assertJsonPath('data.comments', true);
    $comment = (string) Str::uuid();
    ($this->at)('comments', 'POST', '', ['key' => $comment, 'body' => ' '])->assertJsonValidationErrorFor('body');
    ($this->at)('comments', 'POST', '', ['key' => $comment, 'body' => 'Gracias'])->assertCreated()->assertJsonPath('data.comments.0.can_delete', true);
    ($this->as)('beto');
    ($this->at)('comments', 'GET')->assertJsonPath('data.comments.0.body', 'Gracias')->assertJsonPath('data.comments.0.can_delete', false);
    ($this->at)('comments', 'DELETE', "/$comment")->assertNotFound();
    ($this->as)('ajeno');
    ($this->at)('comments', 'GET')->assertForbidden();
    ($this->as)('ana');
    ($this->at)('comments', 'DELETE', "/$comment")->assertOk()->assertJsonPath('data.comments', []);
});

it('una elección puede no dejar cambiar el voto y mostrar todos los resultados al cerrar', function (): void {
    ($this->publish)('CHOICE', ['text' => '¿Cuál?', 'results' => 'CLOSED', 'change' => false, 'options' => [['label' => 'A'], ['label' => 'B'], ['label' => 'C']]], ['closes_at' => now()->addHour()->toIso8601String()]);
    ($this->as)('ana');
    [$a, $b] = array_column(($this->at)('choice', 'GET')->json('data.options'), 'id');
    ($this->at)('choice', 'PUT', '', ['option_id' => $a])->assertOk()->assertJsonPath('data.options.0.votes', null);
    ($this->at)('choice', 'PUT', '', ['option_id' => $a])->assertOk();
    ($this->at)('choice', 'PUT', '', ['option_id' => $b])->assertJsonPath('code', 'VOTE_FIXED');
    $this->travel(61)->minutes();
    ($this->at)('choice', 'GET')->assertJsonPath('data.options.0.votes', 1)->assertJsonPath('data.options.1.votes', 0);
});

it('las palabras puestas en el formulario entran al glosario una sola vez, al publicar', function (): void {
    $settings = ['text' => '', 'learners_add' => false, 'review' => false, 'words' => [['term' => 'Fracción', 'meaning' => 'Una parte'], ['term' => 'Entero', 'meaning' => 'Todo']]];
    ($this->add)('GLOSSARY', [...$settings, 'words' => [...$settings['words'], ['term' => 'entero', 'meaning' => 'Otra vez']]])->assertJsonValidationErrorFor('shared.words.1.term');
    ($this->publish)('GLOSSARY', $settings);
    expect($this->school->call('GET', "/courses/{$this->course}")->json('data.sections.0.items.0.shared.words'))->toBe([]);
    ($this->as)('ana');
    ($this->at)('glossary', 'GET')->assertJsonCount(2, 'data.entries')->assertSee('Una parte');

    ($this->as)('docente');
    ($this->upload)('glossary', 'palabras.csv', "Palabra;Significado\nÁtomo;La parte más pequeña\n;sin palabra\nMol;Una cantidad")->assertOk()
        ->assertJsonPath('data', [['term' => 'Átomo', 'meaning' => 'La parte más pequeña'], ['term' => 'Mol', 'meaning' => 'Una cantidad']]);
    ($this->upload)('glossary', 'vacio.csv', "Palabra;Significado\n")->assertJsonValidationErrorFor('file');
    ($this->as)('ajeno');
    ($this->upload)('glossary', 'palabras.csv', 'a;b')->assertForbidden();
    ($this->as)('ana');
    ($this->upload)('glossary', 'palabras.csv', 'a;b')->assertForbidden();
});

it('una clase que se repite crea todas, a la misma hora', function (): void {
    $shared = ['text' => '', 'url' => 'https://meet.google.com/abc-defg-hij', 'starts_at' => '2030-01-07T15:00:00Z', 'minutes' => 60, 'cancelled' => false];
    ($this->add)('LIVE', $shared, [], ['repeat' => ['every' => 'TWICE', 'second' => '2030-01-15T15:00:00Z', 'times' => 3]])->assertJsonValidationErrorFor('repeat.second');
    ($this->add)('LIVE', $shared, [], ['repeat' => ['every' => 'WEEK', 'times' => 60]])->assertJsonValidationErrorFor('repeat.times');
    ($this->add)('TEXT', ['text' => 'x'], [], ['repeat' => ['every' => 'WEEK', 'times' => 2]])->assertJsonValidationErrorFor('type');
    $items = ($this->add)('LIVE', $shared, [], ['repeat' => ['every' => 'TWICE', 'second' => '2030-01-09T16:00:00Z', 'times' => 3]])->assertCreated()->json('data.sections.0.items');
    expect(array_column($items, 'title'))->toBe(['Participa 1', 'Participa 2', 'Participa 3'])
        ->and(array_map(fn (array $i): string => substr($i['shared']['starts_at'], 0, 16), $items))->toBe(['2030-01-07T15:00', '2030-01-09T16:00', '2030-01-14T15:00']);
});

it('un video se da por visto al llegar al porcentaje que pide el docente', function (): void {
    ($this->publish)('VIDEO', ['text' => '', 'url' => 'https://ejemplo.test/v.mp4', 'duration' => 100, 'no_skip' => false, 'min' => 80, 'pauses' => [], 'captions' => "WEBVTT\n\n00:01.000 --> 00:02.000\nHola"]);
    ($this->as)('ana');
    ($this->at)('video', 'GET')->assertJsonPath('data.min', 80)->assertJsonPath('data.captions', "WEBVTT\n\n00:01.000 --> 00:02.000\nHola");
    ($this->at)('video', 'PUT', '/progress', ['second' => 60, 'ended' => false])->assertOk();
    expect(($this->progress)())->toBe(0);
    $this->travel(2)->minutes();
    ($this->at)('video', 'PUT', '/progress', ['second' => 81, 'ended' => false])->assertOk();
    expect(($this->progress)())->toBe(100);
});

it('un video subido se ve por partes, solo con el enlace propio, y se publica cuando ya se revisó', function (): void {
    $send = fn (string $name, string $bytes, string $kind): TestResponse => $this->school->call('POST', '/files', ['file' => UploadedFile::fake()->createWithContent($name, $bytes), 'kind' => $kind]);
    $mp4 = "\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom".str_repeat('v', 200);
    $send('clase.mp4', '%PDF-1.4', 'video')->assertJsonValidationErrorFor('file');
    $id = $send('clase.mp4', $mp4, 'video')->assertCreated()->assertJsonPath('data.mime', 'video/mp4')->json('data.id');
    $pdf = $send('guia.pdf', "%PDF-1.4\n%fin", 'document')->json('data.id');
    $settings = ['text' => '', 'url' => '', 'file_id' => $id, 'duration' => 100, 'no_skip' => false, 'min' => 80, 'pauses' => [], 'captions' => "WEBVTT\n\n00:01.000 --> 00:02.000\nHola"];
    ($this->add)('VIDEO', [...$settings, 'file_id' => null])->assertJsonValidationErrorFor('shared.url');
    ($this->add)('VIDEO', [...$settings, 'file_id' => $pdf])->assertJsonValidationErrorFor('shared.file_id');
    ($this->publish)('VIDEO', $settings);
    $draft = collect($this->school->call('GET', "/courses/{$this->course}")->json('data.sections.0.items'))->last()['shared'];
    expect($draft['file']['name'])->toBe('clase.mp4')->and($draft['captions'])->not->toBeNull();
    $this->school->call('GET', "/courses/{$this->course}/files/$id")->assertOk();

    ($this->as)('ana');
    $source = ($this->at)('video', 'GET')->assertOk()->assertJsonPath('data.source.own', true)->assertJsonPath('data.source.provider', 'FILE')->json('data.source');
    $part = $this->get($source['ref'], ['Range' => 'bytes=4-11']);
    $part->assertStatus(206)->assertHeader('Content-Type', 'video/mp4')->assertHeader('Content-Range', 'bytes 4-11/'.strlen($mp4));
    ($this->at)('video', 'PUT', '/progress', ['second' => 81, 'ended' => false])->assertOk();
    expect(($this->progress)())->toBe(100);
    ($this->as)('beto');
    $this->get($source['ref'])->assertForbidden();

    ($this->as)('docente');
    $copy = $this->school->call('POST', "/courses/{$this->course}/copy", ['title' => 'Copia'])->assertSuccessful()->json('data.id');
    expect(collect($this->school->call('GET', "/courses/$copy")->json('data.sections.0.items'))->last()['shared']['file']['id'])->toBe($id);
});

it('un PDF que no se descarga se puede ver, y un libro se termina al leerlo entero', function (): void {
    $pdf = $this->school->call('POST', '/files', ['file' => UploadedFile::fake()->createWithContent('guia.pdf', "%PDF-1.4\n%fin"), 'kind' => 'document'])->assertCreated()->json('data.id');
    ($this->publish)('DOCUMENT', ['file_id' => $pdf, 'download' => false]);
    ($this->as)('ana');
    $file = $this->school->call('GET', "/learn/courses/{$this->course}/items/{$this->item}")->assertOk()->json('data.content.file');
    expect($file['url'])->toBeNull()->and($file['view'])->toContain('view=1');
    $shown = $this->get($file['view']);
    $shown->assertOk();
    expect($shown->headers->get('Content-Disposition'))->toStartWith('inline');
    // Quitarle «ver» al enlace no lo vuelve una descarga: deja de estar firmado
    $this->get(str_replace('view=1&', '', $file['view']))->assertForbidden();

    ($this->as)('docente');
    ($this->add)('TEXT', ['text' => 'x'], ['completion' => 'READ'])->assertJsonValidationErrorFor('rule.completion');
    $this->school->call('DELETE', "/items/{$this->item}")->assertSuccessful();
    ($this->publish)('BOOK', ['pages' => [['title' => 'Uno', 'body' => 'x'], ['title' => 'Dos', 'body' => 'y']]], ['completion' => 'READ']);
    ($this->as)('ana');
    $this->school->call('GET', "/learn/courses/{$this->course}/items/{$this->item}")->assertOk();
    expect(($this->progress)())->toBe(0);
    $this->school->call('POST', "/learn/courses/{$this->course}/items/{$this->item}/done")->assertSuccessful();
    expect(($this->progress)())->toBe(100);
});

/** @param array<string, string> $parts */
function docx(array $parts): string
{
    $path = (string) tempnam(sys_get_temp_dir(), 'docx');
    $zip = new ZipArchive;
    $zip->open($path, ZipArchive::OVERWRITE);
    foreach ($parts as $name => $xml) {
        $zip->addFromString("word/$name.xml", '<?xml version="1.0"?>'.$xml);
    }
    $zip->close();
    $bytes = (string) file_get_contents($path);
    unlink($path);

    return $bytes;
}

it('un Word se separa en capítulos por sus títulos, con su texto', function (): void {
    $w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    $p = fn (string $text, string $style = '', string $run = ''): string => '<w:p>'.($style === '' ? '' : "<w:pPr>$style</w:pPr>")."<w:r>$run<w:t>$text</w:t></w:r></w:p>";
    $word = docx([
        'styles' => "<w:styles $w><w:style w:type=\"paragraph\" w:styleId=\"Ttulo1\"><w:name w:val=\"heading 1\"/></w:style><w:style w:type=\"paragraph\" w:styleId=\"Ttulo2\"><w:name w:val=\"heading 2\"/></w:style></w:styles>",
        'numbering' => "<w:numbering $w><w:abstractNum w:abstractNumId=\"0\"><w:lvl><w:numFmt w:val=\"decimal\"/></w:lvl></w:abstractNum><w:num w:numId=\"3\"><w:abstractNumId w:val=\"0\"/></w:num></w:numbering>",
        'document' => "<w:document $w><w:body>".$p('Presentación').$p('Capítulo 1', '<w:pStyle w:val="Ttulo1"/>').$p('Con 2*3 y ').$p('Fuerte', '', '<w:rPr><w:b/></w:rPr>')
            .$p('Uno', '<w:numPr><w:numId w:val="3"/></w:numPr>').$p('Dos', '<w:numPr><w:numId w:val="3"/></w:numPr>').$p('Parte', '<w:pStyle w:val="Ttulo2"/>')
            .'<w:tbl><w:tr><w:tc>'.$p('A').'</w:tc><w:tc>'.$p('B').'</w:tc></w:tr><w:tr><w:tc>'.$p('1').'</w:tc></w:tr></w:tbl><w:p><w:r><w:drawing/></w:r></w:p></w:body></w:document>',
    ]);
    ($this->upload)('book', 'Manual.docx', $word)->assertOk()->assertJsonPath('data', ['chapters' => [
        ['title' => 'Manual', 'body' => 'Presentación'],
        ['title' => 'Capítulo 1', 'body' => "Con 2\\*3 y\n\n**Fuerte**\n\n1. Uno\n1. Dos\n\n# Parte\n\n| A | B |\n|---|---|\n| 1 |  |"],
    ], 'images' => 1]);
    ($this->upload)('book', 'falso.docx', 'no es un word')->assertJsonValidationErrorFor('file');
    ($this->upload)('book', 'malo.docx', docx(['document' => '<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><w:document '.$w.'><w:body>&e;</w:body></w:document>']))->assertJsonValidationErrorFor('file');
});

it('una encuesta usa todos los tipos, salta lo que no toca y guarda solo lo que se preguntó', function (): void {
    ($this->publish)('SURVEY', ['text' => '', 'anonymous' => false, 'change' => true, 'results' => 'NEVER', 'questions' => [
        ['id' => 'q1', 'kind' => 'YESNO', 'text' => '¿Terminaste?', 'required' => true],
        ['id' => 'q2', 'kind' => 'TEXT', 'text' => '¿Por qué no?', 'required' => true, 'page' => true, 'if' => ['question' => 'q1', 'op' => 'IS', 'value' => 'NO']],
        ['kind' => 'NPS', 'text' => '¿Lo recomiendas?', 'required' => true],
        ['kind' => 'STARS', 'text' => 'Estrellas', 'required' => false],
        ['kind' => 'TABLE', 'text' => 'De acuerdo', 'required' => true, 'rows' => [['text' => 'Ritmo'], ['text' => 'Material']]],
        ['kind' => 'ORDER', 'text' => 'Ordena', 'required' => false, 'options' => [['text' => 'A'], ['text' => 'B']]],
        ['kind' => 'SHORT', 'text' => 'Ciudad', 'required' => false],
        ['kind' => 'DATE', 'text' => 'Fecha', 'required' => false],
        ['kind' => 'FILE', 'text' => 'Tu trabajo', 'required' => false],
        ['kind' => 'TEXT', 'text' => 'Vieja', 'required' => true, 'hidden' => true],
    ]]);
    ($this->as)('ana');
    $q = ($this->at)('survey', 'GET')->assertJsonCount(9, 'data.questions')->assertDontSee('Vieja')->json('data.questions');
    [$done, $why, $nps, $stars, $table, $order, $short, $date, $file] = array_column($q, 'id');
    expect($q[1]['if']['question'])->toBe($done);
    [$r1, $r2] = array_column($q[4]['rows'], 'id');
    [$a, $b] = array_column($q[5]['options'], 'id');

    ($this->at)('survey', 'POST', '', ['answers' => [$done => 'NO', $nps => 11, $table => [$r1 => 5]]])->assertJsonValidationErrors(["answers.$why", "answers.$nps", "answers.$table"]);
    $upload = ($this->at)('survey', 'POST', '/files', ['file' => UploadedFile::fake()->image('foto.jpg', 300, 200)])->assertCreated()->json('data.id');
    $answers = [$done => 'YES', $why => 'No debería guardarse', $nps => 10, $stars => 4, $table => [$r1 => 5, $r2 => 3], $order => [$b, $a], $short => 'Lima', $date => '2026-02-30', $file => [$upload]];
    ($this->at)('survey', 'POST', '', ['answers' => [...$answers, $file => [(string) Str::uuid()]]])->assertJsonValidationErrorFor("answers.$file");
    ($this->at)('survey', 'POST', '', ['answers' => $answers])->assertOk()->assertJsonPath('data.can_change', true)
        ->assertJsonMissingPath("data.mine.$why")->assertJsonMissingPath("data.mine.$date")->assertJsonPath("data.mine.$order", [$b, $a])->assertJsonMissingPath('data.results');
    ($this->at)('survey', 'POST', '', ['answers' => [...$answers, $nps => 6]])->assertOk()->assertJsonPath("data.mine.$nps", 6);

    ($this->as)('docente');
    ($this->at)('survey', 'GET')->assertJsonPath('data.answered', 1)->assertJsonPath('data.results.0.counts', [1, 0])->assertJsonPath('data.results.2.recommend', 0)->assertJsonPath('data.results.4.rows.1.average', 3)
        ->assertJsonPath('data.results.5.places', [2, 1])->assertJsonPath('data.results.6.texts.0', ['text' => 'Lima', 'name' => 'Ana Prueba'])->assertJsonPath('data.results.8.files.0.by', 'Ana Prueba');
    $sheet = ($this->at)('survey', 'GET', '/export')->assertOk();
    $rows = iterator_to_array(SheetReader::rows($sheet->baseResponse->getFile()->getPathname(), 'xlsx'), false);
    expect($rows[1][0])->toBe('Ana Prueba')->and($rows[1][1])->toBe('Sí')->and($rows[1][5])->toBe('Ritmo: 5; Material: 3')->and($rows[1][6])->toBe('B; A');
});

it('la condición de una pregunta solo puede mirar una anterior', function (): void {
    $survey = fn (array $if): TestResponse => ($this->add)('SURVEY', ['text' => '', 'anonymous' => true, 'questions' => [
        ['id' => 'q1', 'kind' => 'NPS', 'text' => 'Uno', 'required' => true, 'if' => $if['question'] === 'q2' ? $if : null], ['id' => 'q2', 'kind' => 'ONE', 'text' => 'Dos', 'required' => true, 'options' => [['id' => 'a', 'text' => 'A'], ['id' => 'b', 'text' => 'B']]],
        ['id' => 'q3', 'kind' => 'TEXT', 'text' => 'Tres', 'required' => false, 'if' => $if['question'] === 'q2' ? null : $if]]]);
    $survey(['question' => 'q2', 'op' => 'IS', 'value' => 'a'])->assertJsonValidationErrorFor('shared.questions.0.if');
    $survey(['question' => 'q1', 'op' => 'IS', 'value' => 5])->assertJsonValidationErrorFor('shared.questions.2.if');
    $survey(['question' => 'q1', 'op' => 'MAX', 'value' => 11])->assertJsonValidationErrorFor('shared.questions.2.if');
    $survey(['question' => 'q1', 'op' => 'MAX', 'value' => 6])->assertCreated();
});

it('quien respondió ve resultados desde 5 respuestas, sin lo que escribieron los demás', function (): void {
    $settings = ['text' => '', 'anonymous' => true, 'results' => 'ANSWERED', 'questions' => [['kind' => 'STARS', 'text' => '¿Qué tal?', 'required' => true], ['kind' => 'TEXT', 'text' => '¿Algo más?', 'required' => false]]];
    ($this->publish)('SURVEY', $settings);
    foreach (['ana', 'beto', 'carla', 'dora'] as $who) {
        ($this->as)($who);
        $q ??= array_column(($this->at)('survey', 'GET')->json('data.questions'), 'id');
        ($this->at)('survey', 'POST', '', ['answers' => [$q[0] => 4, $q[1] => "De $who"]])->assertOk()->assertJsonPath('data.results', [])->assertJsonPath('data.can_change', false);
    }
    ($this->as)('elsa');
    ($this->at)('survey', 'GET')->assertJsonMissingPath('data.results');
    ($this->at)('survey', 'POST', '', ['answers' => [$q[0] => 5]])->assertOk()->assertJsonCount(1, 'data.results')->assertJsonPath('data.results.0.average', 4.2)->assertDontSee('De ana');
    ($this->at)('survey', 'GET', '/export')->assertForbidden();

    // Con respuestas: se puede ocultar, mover y agregar; no quitar
    ($this->as)('docente');
    $questions = ($this->at)('survey', 'GET')->json('data.questions');
    ($this->edit)([...$settings, 'questions' => [['kind' => 'SHORT', 'text' => 'Nueva', 'required' => false], [...$questions[1], 'hidden' => true], $questions[0]]])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    ($this->edit)([...$settings, 'questions' => [$questions[0]]])->assertOk();
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk()->assertJsonPath('data.problem', fn (string $why): bool => str_contains($why, 'ya tiene respuestas'));

    // De una anónima, el Excel trae solo totales
    $sheet = ($this->at)('survey', 'GET', '/export')->assertOk();
    $rows = iterator_to_array(SheetReader::rows($sheet->baseResponse->getFile()->getPathname(), 'xlsx'), false);
    expect($rows[0])->toBe(['Pregunta', 'Respuesta', 'Cuántos']);
});

it('una encuesta se compara con la de otro curso que dicta', function (): void {
    $settings = ['text' => '', 'anonymous' => false, 'questions' => [['kind' => 'STARS', 'text' => '¿Qué tal?', 'required' => true], ['kind' => 'SHORT', 'text' => 'Ciudad', 'required' => false]]];
    ($this->publish)('SURVEY', $settings);
    [$old, $oldItem] = [$this->course, $this->item];
    ($this->as)('ana');
    [$stars, $city] = array_column(($this->at)('survey', 'GET')->json('data.questions'), 'id');
    ($this->at)('survey', 'POST', '', ['answers' => [$stars => 3, $city => 'Lima']])->assertOk();

    ($this->as)('docente');
    $course = $this->school->call('POST', '/courses', ['title' => 'Nuevo'])->json('data');
    [$this->course, $this->section] = [$course['id'], $course['sections'][0]['id']];
    ($this->publish)('SURVEY', $settings);
    ($this->at)('survey', 'GET', '/comparable')->assertOk()->assertJsonPath('data.0.item', $oldItem)->assertJsonPath('data.0.same', 2);
    $mine = ($this->at)('survey', 'GET')->json('data.questions.0.id');
    ($this->at)('survey', 'GET', "/compare/$old/$oldItem")->assertOk()->assertJsonPath("data.results.$mine.average", 3)->assertDontSee('Lima');
    ($this->as)('ajeno');
    ($this->at)('survey', 'GET', "/compare/$old/$oldItem")->assertForbidden();
});

it('las preguntas de una encuesta llegan de un Excel', function (): void {
    $template = $this->school->call('GET', '/survey-template')->assertOk();
    $bytes = (string) file_get_contents($template->baseResponse->getFile()->getPathname());
    ($this->upload)('survey', 'plantilla.xlsx', $bytes)->assertOk()->assertJsonCount(7, 'data')->assertJsonPath('data.1.options.0.text', 'Los casos reales')->assertJsonPath('data.2.kind', 'NPS')->assertJsonPath('data.0.required', true)->assertJsonPath('data.3.rows.1.text', 'Los materiales fueron claros');
    ($this->upload)('survey', 'x.csv', "Pregunta;Tipo;Opciones\n¿Cuál?;Una opción;Sola")->assertJsonValidationErrorFor('file');
    ($this->upload)('survey', 'x.csv', "Pregunta;Tipo\n¿Cuál?;Rara")->assertJsonValidationErrorFor('file');
    ($this->upload)('survey', 'x.csv', "Otra\n1")->assertJsonValidationErrorFor('file');
});

it('una palabra del glosario lleva su categoría y una imagen, y solo la ve quien ve la palabra', function (): void {
    ($this->add)('GLOSSARY', ['text' => '', 'learners_add' => true, 'review' => true, 'categories' => ['Química', 'química']])->assertJsonValidationErrorFor('shared.categories.0');
    ($this->publish)('GLOSSARY', ['text' => '', 'learners_add' => true, 'review' => true, 'categories' => ['Química', 'Física'],
        'words' => [['term' => 'Mol', 'meaning' => 'Una cantidad', 'category' => 'Química'], ['term' => 'Fuerza', 'meaning' => 'Mueve', 'category' => 'Inventada']]]);
    $photo = fn (): string => ($this->at)('glossary', 'POST', '/files', ['file' => UploadedFile::fake()->image('foto.jpg', 300, 200)])->assertCreated()->json('data.id');
    $word = fn (array $more) => ($this->at)('glossary', 'POST', '', ['key' => (string) Str::uuid(), 'term' => 'Átomo', 'meaning' => 'Lo más pequeño', ...$more]);

    ($this->as)('ana');
    ($this->at)('glossary', 'GET')->assertJsonPath('data.categories', ['Química', 'Física'])->assertJsonPath('data.entries.0.category', null)->assertJsonPath('data.entries.1.category', 'Química');
    ($this->at)('glossary', 'POST', '/files', ['file' => UploadedFile::fake()->createWithContent('a.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n")])->assertUnprocessable();
    $word(['category' => 'Arte'])->assertJsonValidationErrorFor('category');
    $file = $photo();
    $word(['category' => 'Química', 'image_id' => $file])->assertNoContent();
    $mine = fn () => collect(($this->at)('glossary', 'GET')->json('data.entries'))->firstWhere('term', 'Átomo');
    expect($mine()['image']['id'])->toBe($file)->and($mine()['pending'])->toBeTrue();
    // Lo que otro subió no sirve como imagen propia, y la palabra tampoco queda a medias
    ($this->as)('beto');
    expect($mine())->toBeNull();
    $word(['term' => 'Robada', 'image_id' => $file])->assertJsonValidationErrorFor('file_ids');
    ($this->as)('docente');
    expect(collect(($this->at)('glossary', 'GET')->json('data.entries'))->pluck('term')->all())->not->toContain('Robada');
    ($this->at)('glossary', 'POST', "/{$mine()['id']}/approve")->assertNoContent();
    ($this->as)('beto');
    expect($mine()['image']['id'])->toBe($file);
});

it('el docente decide qué se publica en un muro: de todo, solo fotos o solo texto', function (): void {
    $pdf = fn () => ($this->at)('wall', 'POST', '/files', ['file' => UploadedFile::fake()->createWithContent('a.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n")]);
    $photo = fn () => ($this->at)('wall', 'POST', '/files', ['file' => UploadedFile::fake()->image('foto.jpg', 300, 200)]);
    $post = fn (array $files) => ($this->at)('wall', 'POST', '', ['key' => (string) Str::uuid(), 'body' => 'Miren', 'file_ids' => $files]);
    $wall = fn (string $accepts): array => ['text' => '', 'review' => false, 'social' => true, 'accepts' => $accepts, 'columns' => []];

    ($this->publish)('WALL', $wall('ALL'));
    $all = $this->item;
    ($this->publish)('WALL', $wall('PHOTOS'));
    $photos = $this->item;
    ($this->publish)('WALL', $wall('TEXT'));
    $text = $this->item;
    ($this->as)('ana');
    [$this->item, $document] = [$all, null];
    $document = $pdf()->assertCreated()->json('data.id');

    $this->item = $photos;
    ($this->at)('wall', 'GET')->assertJsonPath('data.accepts', 'PHOTOS');
    $pdf()->assertUnprocessable();
    // El documento que subió en el otro muro tampoco entra aquí
    $post([$document])->assertJsonValidationErrorFor('file_ids');
    $post([$photo()->assertCreated()->json('data.id')])->assertNoContent();

    $this->item = $text;
    $photo()->assertNotFound();
    $post([$document])->assertJsonValidationErrorFor('file_ids');
    $post([])->assertNoContent();
});

it('una carpeta puede dejar mirar sus archivos sin descargarlos', function (): void {
    $file = $this->school->call('POST', '/files', ['kind' => 'document', 'file' => UploadedFile::fake()->createWithContent('a.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n")])->assertCreated()->json('data.id');
    $this->school->asSystem(fn ($db) => $db->table('files')->where('id', $file)->update(['scan_status' => 'CLEAN']));
    $folder = fn (bool $download): string => collect($this->school->call('POST', "/courses/{$this->course}/items", ['section_id' => $this->section, 'type' => 'FOLDER', 'title' => 'Guías', 'file_ids' => [$file], 'download' => $download])->assertCreated()->json('data.sections.0.items'))->last()['id'];
    [$free, $shut] = [$folder(true), $folder(false)];
    $this->school->call('POST', "/courses/{$this->course}/participants", ['student_ids' => [$this->ana]]);
    $this->school->call('POST', "/courses/{$this->course}/publish")->assertOk();
    ($this->as)('ana');
    $first = fn (string $id): array => $this->school->call('GET', "/learn/courses/{$this->course}/items/$id")->assertOk()->json('data.content.files.0');
    expect($first($free)['url'])->toBeString()->and($first($shut)['url'])->toBeNull()->and($first($shut)['view'])->toBeString();
});
