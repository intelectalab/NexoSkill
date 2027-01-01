<?php

declare(strict_types=1);

use App\Modules\Questions\Application\QuestionImages;
use App\Modules\Teachers\Application\MoveContent;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\School;

/** Pistas y fichas con imagen, audio o video, subidos o de otro sitio. */
beforeEach(function (): void {
    Storage::fake(config()->string('filesystems.files_disk'));
    $this->school = new School($this);
    $this->own = 'docente-'.Str::lower(Str::random(8)).'@ejemplo.test';
    $this->teacher = $this->school->person('TEACHER', $this->own);
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->as = fn (string $email) => $this->school->call('DELETE', '/session') && $this->school->signIn($email)->assertOk();
    ($this->as)($this->own);
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Animales', 'title' => 'Andes'])->json('topic_id');
    $this->photo = fn (string $alt): array => ['id' => $this->school->call('POST', '/images', ['file' => UploadedFile::fake()->image('puma-secreto.jpg', 600, 400), 'alt' => $alt, 'author' => 'Rosa', 'license' => 'CC_BY', 'source' => 'https://ejemplo.test/foto'])->assertCreated()->json('data.id'), 'ratio' => 1.5];
    $this->save = fn (string $kind, array $content, bool $publish = true) => $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind, ['content' => $content, 'publish' => $publish]));
    $this->sound = fn (string $purpose = 'question_audio', string $status = 'CLEAN'): string => $this->school->file($this->teacher, $purpose, $status);
});

$film = ['url' => 'https://www.youtube.com/watch?v=abcdefghijk'];

it('en la misma sopa, una pista es imagen, otra audio, otra video y otra texto', function () use ($film): void {
    $audio = ($this->sound)();
    $image = ($this->photo)('Un felino en la montaña');
    $saved = ($this->save)('wordsearch', ['words' => [
        ['word' => 'puma', 'clue' => '', 'media' => ['image' => $image]], ['word' => 'cóndor', 'clue' => 'Escucha', 'media' => ['audio' => ['id' => $audio, 'name' => 'condor.mp3']]],
        ['word' => 'llama', 'clue' => '', 'media' => ['video' => $film]], ['word' => 'vicuña', 'clue' => 'Está en el escudo'],
    ]])->assertCreated()->json('data');
    $words = $saved['content']['words'];
    expect($words[3])->toEqual(['word' => 'vicuña', 'clue' => 'Está en el escudo'])->and($words[1]['media']['audio'])->toMatchArray(['id' => $audio, 'name' => 'condor.mp3']);
    $this->school->call('PUT', "/questions/{$saved['id']}", [...question($this->topic, 'wordsearch'), 'content' => $saved['content']])->assertOk()->assertJsonPath('data.content.words.0.media.image.id', $image['id']);

    [$course, $item] = activity($this->school, [$saved['id']], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $answer = $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk();
    $clues = $answer->json('data.content.activity.questions.0.prompt.clues');
    expect($clues[0])->toMatchArray(['text' => '', 'shown' => false])->and($clues[0]['media']['image'])->toMatchArray(['alt' => 'Un felino en la montaña', 'author' => 'Rosa', 'license' => 'CC_BY'])
        ->and($clues[1]['media']['audio'])->toHaveKeys(['id', 'url'])->not->toHaveKey('name')->and($clues[1]['media']['audio']['url'])->toContain('signature=')
        ->and($clues[2]['media']['video'])->toBe($film)->and($clues[3])->not->toHaveKey('media')
        // Ni la palabra ni el nombre de los archivos
        ->and($answer->getContent())->not->toContain('puma')->not->toContain('condor')->not->toContain('llama');
    // El alumno lo oye con su enlace, y nadie más
    $url = Str::after($clues[1]['media']['audio']['url'], '/api/v1');
    Storage::disk('files')->put($audio, 'sonido');
    $this->school->call('GET', $url)->assertOk()->assertHeader('Content-Type', 'audio/webm');
    ($this->as)($this->own);
    $this->school->call('GET', $url)->assertForbidden();
});

it('si la descripción de la imagen dice la respuesta, al alumno no se le dice', function (string $kind, Closure $content, string $at): void {
    $image = ($this->photo)('Dos Pumas al sol');
    $shown = fn (array $image): array => (array) data_get($this->school->call('POST', '/questions/preview', [...question($this->topic, $kind, ['content' => $content($image)]), 'seed' => 4])->assertOk()->json('data.prompt'), $at);
    $alts = fn (array $list): array => array_values(array_filter(array_map(fn (array $row): ?string => $row['media']['image']['alt'] ?? null, $list)));
    expect($alts($shown($image)))->toBe([QuestionImages::HUSHED])
        // Con otra descripción para esta pista, se dice esa
        ->and($alts($shown([...$image, 'say' => 'Dos felinos echados'])))->toBe(['Dos felinos echados'])
        ->and($alts($shown([...$image, 'say' => 'Son púmas'])))->toBe([QuestionImages::HUSHED]);
    $saved = ($this->save)($kind, $content([...$image, 'say' => 'Dos felinos echados']))->assertCreated();
    expect($saved->getContent())->toContain('Dos felinos echados');
})->with([
    'sopa' => ['wordsearch', fn (array $i): array => ['words' => [['word' => 'puma', 'clue' => '', 'media' => ['image' => $i]], ['word' => 'llama', 'clue' => 'Da lana']]], 'clues'],
    'crucigrama' => ['crossword', fn (array $i): array => ['words' => [['answer' => 'puma', 'clue' => '', 'media' => ['image' => $i]], ['answer' => 'pluma', 'clue' => 'De un ave'], ['answer' => 'llama', 'clue' => 'Da lana']]], 'entries'],
    'relacionar' => ['match', fn (array $i): array => ['pairs' => [['left' => '', 'right' => 'puma', 'media' => ['left' => ['image' => $i]]], ['left' => 'Ave', 'right' => 'cóndor']], 'extras' => []], 'left'],
    'clasificar' => ['drag_classify', fn (array $i): array => ['groups' => [['name' => 'Pumas', 'items' => [['text' => '', 'media' => ['image' => $i]]]], ['name' => 'Aves', 'items' => ['Cóndor', 'Colibrí']]]], 'items'],
]);

it('relacionar, clasificar y ordenar llevan medios, y dos fichas de solo imagen no valen lo mismo', function () use ($film): void {
    [$one, $two] = [($this->photo)('Primera foto'), ($this->photo)('Segunda foto')];
    $match = ['pairs' => [['left' => 'Uno', 'right' => '', 'media' => ['right' => ['image' => $one]]], ['left' => 'Dos', 'right' => '', 'media' => ['right' => ['image' => $two]]]], 'extras' => [['text' => '', 'media' => ['audio' => ['url' => 'https://ejemplo.test/a.mp3']]], 'Tres']];
    $ask = fn (array $response = []): array => $this->school->call('POST', '/questions/preview', [...question($this->topic, 'match', ['content' => $match]), 'seed' => 4, ...($response === [] ? [] : ['response' => $response, 'try' => 2])])->assertOk()->json('data');
    $prompt = $ask()['prompt'];
    $left = array_column($prompt['left'], 'id', 'text');
    $right = collect($prompt['right'])->mapWithKeys(fn (array $c): array => [$c['media']['image']['id'] ?? $c['text'] => $c['id']]);
    expect($ask(['pairs' => [$left['Uno'] => $right[$one['id']], $left['Dos'] => $right[$two['id']]]])['result']['fraction'])->toEqual(1)
        ->and($ask(['pairs' => [$left['Uno'] => $right[$two['id']], $left['Dos'] => $right[$one['id']]]])['result']['fraction'])->toEqual(0);
    $saved = ($this->save)('match', $match)->assertCreated()->json('data.content');
    expect($saved['extras'])->toContain('Tres')->and($saved['pairs'][1]['media'])->toHaveKeys(['right']);

    $groups = ['groups' => [['name' => 'A', 'items' => ['Texto', ['text' => 'Con foto', 'media' => ['image' => $one]]]], ['name' => 'B', 'items' => [['text' => '', 'media' => ['video' => $film]]]]]];
    $items = ($this->save)('drag_classify', $groups)->assertCreated()->json('data.content.groups');
    expect($items[0]['items'][0])->toBe('Texto')->and($items[0]['items'][1])->toMatchArray(['text' => 'Con foto'])->and($items[1]['items'][0]['media']['video'])->toBe($film);
    ($this->save)('order', ['items' => ['Primero', ['text' => '', 'media' => ['image' => $one]], ['text' => '', 'media' => ['image' => $two]]]])->assertCreated()->assertJsonPath('data.content.items.0', 'Primero')->assertJsonPath('data.content.items.2.media.image.id', $two['id']);
    ($this->save)('order', ['items' => ['Primero', ['text' => '', 'media' => ['image' => $one]], ['text' => '', 'media' => ['image' => $one]]]])->assertJsonValidationErrorFor('content.items.2');
    ($this->save)('order', ['items' => ['Primero', 'Segundo', ['text' => ' ']]])->assertJsonValidationErrorFor('content.items.2');
});

it('una carta suena: tapada no se sabe, y al voltearla llega su enlace', function (): void {
    $audio = ($this->sound)();
    $content = ['pairs' => [['a' => '', 'b' => 'Vaca', 'media' => ['a' => ['audio' => ['id' => $audio, 'name' => 'mugido.mp3']]]], ['a' => 'Oveja', 'b' => 'Cordero'], ['a' => 'Yegua', 'b' => 'Potro']]];
    $data = [...question($this->topic, 'memory_pairs', ['content' => $content]), 'seed' => 5];
    expect($this->school->call('POST', '/questions/preview', $data)->assertOk()->getContent())->not->toContain($audio);
    $heard = null;
    foreach (range(0, 5) as $card) {
        $board = $this->school->call('POST', '/questions/preview', [...$data, 'moves' => [['move' => ['card' => $card], 'at' => 1]]])->json('data.board.cards');
        $heard ??= $board[$card]['media']['audio'] ?? null;
    }
    expect($heard)->toHaveKeys(['id', 'url'])->not->toHaveKey('name');
    ($this->save)('memory_pairs', $content)->assertCreated()->assertJsonPath('data.content.pairs.0.media.a.audio.name', 'mugido.mp3');
    ($this->save)('recall_cards', ['cards' => [['front' => '', 'back' => 'Vaca', 'media' => ['front' => ['audio' => ['id' => $audio]]]], ['front' => 'b', 'back' => 'c'], ['front' => 'd', 'back' => 'e']]])->assertCreated();
});

it('no se guarda con un archivo ajeno, sin revisar, de otra clase o con un enlace que no suena', function (): void {
    $words = fn (array $media): array => ['words' => [['word' => 'puma', 'clue' => 'Felino', 'media' => $media], ['word' => 'llama', 'clue' => 'Da lana']]];
    foreach ([(string) Str::uuid(), $this->school->file($this->ana, 'answer_recording'), ($this->sound)('question_video')] as $bad) {
        ($this->save)('wordsearch', $words(['audio' => ['id' => $bad]]))->assertJsonValidationErrorFor('content.words.0.media.audio');
    }
    $pending = ($this->sound)(status: 'PENDING');
    ($this->save)('wordsearch', $words(['audio' => ['id' => $pending]]))->assertJsonValidationErrorFor('content.words.0.media.audio');
    $draft = ($this->save)('wordsearch', $words(['audio' => ['id' => $pending]]), false)->assertCreated()->json('data.id');
    // Tampoco se publica en grupo mientras se revisa
    $this->school->call('POST', '/questions/publish', ['question_ids' => [$draft]])->assertUnprocessable();
    foreach (['http://ejemplo.test/a.mp3', 'https://ejemplo.test/pagina', 'javascript:alert(1)//.mp3'] as $url) {
        ($this->save)('wordsearch', $words(['audio' => ['url' => $url]]))->assertJsonValidationErrorFor('content.words.0.media.audio');
        ($this->save)('wordsearch', $words(['video' => ['url' => $url]]))->assertJsonValidationErrorFor('content.words.0.media.video');
    }
    ($this->save)('crossword', ['words' => [['answer' => 'puma', 'clue' => ''], ['answer' => 'pluma', 'clue' => 'De un ave'], ['answer' => 'llama', 'clue' => 'Da lana']]])->assertJsonValidationErrorFor('content.words.0.clue');

    // La de otra persona, solo si ya está en una pregunta que puede abrir
    $other = $this->school->person('TEACHER', 'otro-'.Str::lower(Str::random(6)).'@ejemplo.test');
    $theirs = $this->school->file($other, 'question_audio');
    ($this->save)('wordsearch', $words(['audio' => ['id' => $theirs]]))->assertJsonValidationErrorFor('content.words.0.media.audio');
});

it('se sube el video de una pista, y no es material del curso', function (): void {
    $mp4 = "\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom".str_repeat("\x00", 64);
    $id = $this->school->call('POST', '/files', ['file' => UploadedFile::fake()->createWithContent('clase.mp4', $mp4), 'kind' => 'video', 'for_question' => true])->assertCreated()->json('data.id');
    expect(School::db()->table('files')->where('tenant_id', $this->school->tenant)->where('id', $id)->value('purpose'))->toBe('question_video');
    School::db()->table('files')->where('tenant_id', $this->school->tenant)->where('id', $id)->update(['scan_status' => 'CLEAN']);
    ($this->save)('wordsearch', ['words' => [['word' => 'puma', 'clue' => '', 'media' => ['video' => ['id' => $id, 'name' => 'clase.mp4']]], ['word' => 'llama', 'clue' => 'Da lana']]])->assertCreated();
    // Lo de una pista nunca se borra por no usado
    School::db()->table('files')->where('tenant_id', $this->school->tenant)->update(['created_at' => now()->subYear()]);
    expect(array_column(School::db()->select('select id from app.files_unused(1000)'), 'id'))->not->toContain($id);
});

it('en el formato propio van dentro las imágenes y los audios de las pistas, y en los demás no cabe y se dice', function () use ($film): void {
    $audio = ($this->sound)();
    Storage::disk('files')->put($audio, "RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x44\xac\x00\x00\x88\x58\x01\x00\x02\x00\x10\x00data\x00\x00\x00\x00");
    ($this->save)('wordsearch', ['words' => [
        ['word' => 'puma', 'clue' => '', 'media' => ['image' => [...($this->photo)('Un puma'), 'say' => 'Un felino']]], ['word' => 'cóndor', 'clue' => '', 'media' => ['audio' => ['id' => $audio, 'name' => 'canto']]],
        ['word' => 'llama', 'clue' => '', 'media' => ['video' => $film, 'audio' => ['url' => 'https://ejemplo.test/a.mp3']]],
    ]])->assertCreated();
    $out = fn (string $format): array => $this->school->call('GET', "/banks/{$this->bank}/export?format=$format")->assertOk()->json('data');
    expect($out('xml'))->toMatchArray(['count' => 0, 'left_out' => ['wordsearch' => 1]]);
    $text = $out('json')['text'];
    expect($text)->not->toContain($audio);
    $words = json_decode($text, true)['questions'][0]['content']['words'];
    expect($words[0]['media']['image'])->toMatchArray(['say' => 'Un felino'])->toHaveKey('file')->and($words[1]['media']['audio'])->toHaveKey('file')->and($words[2]['media'])->toEqual(['video' => $film, 'audio' => ['url' => 'https://ejemplo.test/a.mp3']]);

    $there = new School($this);
    $there->person('COORDINATOR', 'admin@ejemplo.test');
    $there->signIn('admin@ejemplo.test')->assertOk();
    $bank = $there->call('GET', '/bank')->json('data.id');
    $there->call('POST', "/banks/$bank/import", ['file' => UploadedFile::fake()->createWithContent('preguntas.json', $text), 'save' => true])->assertOk()->assertJsonPath('data.errors', []);
    $id = School::db()->table('questions')->where('tenant_id', $there->tenant)->value('id');
    $back = $there->call('GET', "/questions/$id")->assertOk()->json('data.content.words');
    expect($back[0]['media']['image'])->toMatchArray(['say' => 'Un felino', 'author' => 'Rosa'])->and($back[1]['media']['audio']['name'])->toBe('canto')->and($back[1]['media']['audio']['id'])->not->toBe($audio)->and($back[2]['media']['video'])->toBe($film);
});

it('al llevar el banco a otra institución, los audios y las imágenes de las pistas van con él', function (): void {
    School::db()->table('tenants')->where('id', $this->school->tenant)->update(['kind' => 'TEACHER', 'listed' => false]);
    $audio = ($this->sound)();
    Storage::disk('files')->put($audio, 'sonido');
    ($this->save)('word_wheel', ['words' => [['word' => 'agua', 'clue' => '', 'media' => ['audio' => ['id' => $audio, 'name' => 'gotas']]], ['word' => 'boca', 'clue' => '', 'media' => ['image' => ($this->photo)('Unos labios')]], ['word' => 'casa', 'clue' => 'Donde vives']], 'seconds' => null])->assertCreated();
    $there = new School($this);
    $there->person('COORDINATOR', 'admin@ejemplo.test');
    $there->person('TEACHER', $this->own);
    $this->school->call('POST', '/transfers', ['to' => $there->tenant, 'courses' => [], 'bank' => true, 'declares' => true])->assertOk();
    $there->signIn('admin@ejemplo.test')->assertOk();
    $id = $there->call('GET', '/transfers/received')->json('data.0.id');
    Queue::fake([MoveContent::class]);
    $there->call('POST', "/transfers/$id/decision", ['accept' => true])->assertOk();
    app()->call([new MoveContent($id), 'handle']);

    $question = School::db()->table('questions')->where('tenant_id', $there->tenant)->value('id');
    $words = $there->call('GET', "/questions/$question")->assertOk()->json('data.content.words');
    expect($words[0]['media']['audio'])->toMatchArray(['name' => 'gotas'])->and($words[0]['media']['audio']['id'])->not->toBe($audio)->and($words[1]['media']['image']['alt'])->toBe('Unos labios')
        ->and(School::db()->table('files')->where('tenant_id', $there->tenant)->where('purpose', 'question_audio')->count())->toBe(1);
});

it('la ruleta y el rompecabezas se juegan en una actividad, y el plan los trae con los demás juegos', function (): void {
    $wheel = ($this->save)('word_wheel', ['words' => [['word' => 'agua', 'clue' => 'Se bebe'], ['word' => 'árbol', 'has' => 'B', 'clue' => '', 'media' => ['image' => ($this->photo)('Un árbol grande')]], ['word' => 'casa', 'clue' => 'Donde vives']], 'seconds' => null])->assertCreated()->json('data.id');
    $puzzle = ($this->save)('puzzle', ['image' => ($this->photo)('Un mapa'), 'size' => 3, 'show' => false])->assertCreated()->json('data.id');
    [$course, $item] = activity($this->school, [$wheel, $puzzle], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $first = $this->school->call('GET', $path)->assertOk();
    [$one, $two] = $first->json('data.content.activity.questions');
    expect($first->getContent())->not->toContain('Donde vives')->not->toContain('agua')
        ->and($one['board']['clue'])->toMatchArray(['letter' => 'A', 'has' => false, 'text' => 'Se bebe'])->and($two['board']['pieces'])->toHaveCount(9)->and($two['prompt']['image']['url'])->toContain('signature=');
    $play = fn (string $id, int $turn, array $move): array => $this->school->call('POST', "$path/questions/$id/moves", ['turn' => $turn, 'move' => $move])->assertOk()->json('data');
    $next = $play($one['id'], 0, ['say' => 'AGUA'])['board'];
    expect($next['last'])->toMatchArray(['right' => true])->and($next['clue']['letter'])->toBe('B')->and($next['clue']['media']['image']['alt'])->toBe(QuestionImages::HUSHED);
    $end = $play($one['id'], 1, ['stop' => true]);
    expect($end['board'])->toMatchArray(['hits' => 1, 'misses' => 0, 'pending' => 2])->and($end['result']['state'])->toBe('PARTIAL');
    $piece = $two['board']['pieces'][0];
    expect($play($two['id'], 0, ['piece' => 0, 'slot' => ($piece['row'] * 3 + $piece['col'] + 1) % 9])['board'])->toMatchArray(['placed' => 0, 'misses' => 1]);
});

it('de dónde salió la imagen de una pista se dice recién al cerrar la pregunta', function (): void {
    $add = fn (string $author): array => ['id' => $this->school->call('POST', '/images', ['file' => UploadedFile::fake()->image('x.jpg', 600, 400), 'alt' => 'Un órgano', 'author' => $author, 'license' => 'CC_BY', 'source' => 'https://commons.wikimedia.org/wiki/File:Human_heart.jpg'])->assertCreated()->json('data.id'), 'ratio' => 1.5];
    $image = $add('Rosa Quispe');
    $ask = fn (array $image, array $more = []) => $this->school->call('POST', '/questions/preview', [...question($this->topic, 'wordsearch', ['content' => ['words' => [['word' => 'corazón', 'clue' => '', 'media' => ['image' => $image]], ['word' => 'llama', 'clue' => 'Da lana']]]]), 'seed' => 4, ...$more])->assertOk();
    $open = $ask($image);
    expect($open->getContent())->not->toContain('Human_heart')->and($open->json('data.prompt.clues.0.media.image'))->toMatchArray(['author' => 'Rosa Quispe', 'license' => 'CC_BY', 'source' => '', 'alt' => 'Un órgano'])
        // Con otra oportunidad por delante, tampoco
        ->and($ask($image, ['response' => ['found' => [[0, 0, 0, 1]]], 'try' => 1])->getContent())->not->toContain('Human_heart');
    $closed = $ask($image, ['response' => ['found' => [[0, 0, 0, 1]]], 'try' => 2])->json('data.result.owed');
    expect($closed)->toHaveCount(1)->and($closed[0]['image'])->toMatchArray(['author' => 'Rosa Quispe', 'source' => 'https://commons.wikimedia.org/wiki/File:Human_heart.jpg']);
    // Tampoco el autor, si se llama como la respuesta
    expect($ask($add('Museo del Corazón'))->json('data.prompt.clues.0.media.image.author'))->toBe(QuestionImages::LATER);

    // El docente la ve completa, y guardar otra vez no cambia nada
    $saved = ($this->save)('wordsearch', ['words' => [['word' => 'corazón', 'clue' => '', 'media' => ['image' => $image]], ['word' => 'llama', 'clue' => 'Da lana']]])->assertCreated()->json('data');
    expect($saved['content']['words'][0]['media']['image'])->toMatchArray(['source' => 'https://commons.wikimedia.org/wiki/File:Human_heart.jpg'])->not->toHaveKey('quiet');
    [$course, $item] = activity($this->school, [$saved['id']], $this->ana);
    ($this->as)('ana@ejemplo.test');
    expect($this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk()->getContent())->not->toContain('Human_heart')->toContain('Rosa Quispe');
});
