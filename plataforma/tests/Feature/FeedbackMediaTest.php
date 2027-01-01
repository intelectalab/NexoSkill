<?php

declare(strict_types=1);

use App\Modules\Files\Infrastructure\VirusScanner;
use App\Modules\Questions\Application\CheckLinks;
use App\Modules\Questions\Application\Import\NativeFile;
use App\Modules\Questions\Application\ProbeLink;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake(config()->string('filesystems.files_disk'));
    $this->app->instance(VirusScanner::class, new class implements VirusScanner
    {
        public function isClean(string $path): bool
        {
            return true;
        }
    });
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    School::$image = $this->school->picture($this->teacher);
    ($this->as)('docente');
    $this->bank = $this->school->call('GET', '/bank')->assertOk()->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Geografía', 'title' => 'Capitales'])->assertCreated()->json('topic_id');
    // Un WAV de verdad: se reconoce por su contenido
    $this->wav = 'RIFF'.pack('V', 36 + 800).'WAVEfmt '.pack('VvvVVvv', 16, 1, 1, 8000, 8000, 1, 8).'data'.pack('V', 800).str_repeat("\x80", 800);
    $this->audio = fn (): string => $this->school->call('POST', '/text-files', ['file' => UploadedFile::fake()->createWithContent('por que.wav', $this->wav), 'kind' => 'audio'])->assertCreated()->json('data.id');
    $this->save = fn (array $over, string $kind = 'single') => $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind, $over));
    $this->withSaid = fn (string $said): array => ['options' => [['text' => 'Lima', 'correct' => true], ['text' => 'Cusco', 'feedback' => $said], ['text' => 'Puno']]];
});

it('la retroalimentación de una opción y la general llevan audio y video, y el alumno los recibe recién al fallar', function (): void {
    $audio = ($this->audio)();
    $said = "Escucha por qué.\n\n[[audio:$audio|por que.wav]]";
    $general = EXPLANATION."\n\n[[video:https://www.youtube.com/watch?v=abcdefghijk]]";
    $id = ($this->save)(['content' => ($this->withSaid)($said), 'explanation' => $general])->assertCreated()->json('data.id');
    expect($this->school->call('GET', "/questions/$id")->json('data'))->toMatchArray(['explanation' => $general])->content->options->{1}->feedback->toBe($said);
    [$course, $item] = activity($this->school, [$id], $this->ana);

    ($this->as)('ana');
    $open = $this->school->call('GET', "/learn/courses/$course/items/$item")->assertOk()->assertDontSee($audio)->assertDontSee('abcdefghijk')->json('data.content.activity.questions.0');
    $pick = collect($open['prompt']['options'])->pluck('id', 'text');
    $answer = fn (string $text) => $this->school->call('POST', "/learn/courses/$course/items/$item/questions/{$open['id']}", ['key' => (string) Str::uuid(), 'response' => ['selected' => $pick[$text]]])->assertOk()->json('data.result');

    $first = $answer('Cusco');
    expect($first['state'])->toBe('RETRY')->and($first['feedback'])->toBe([$said])->and(json_encode($first))->not->toContain('abcdefghijk');
    $this->school->call('GET', "/text-files/$audio")->assertOk()->assertHeader('Content-Type', 'audio/x-wav');
    expect($answer('Puno')['explanation'])->toBe($general);
});

it('lo subido ocupa el espacio de la institución y lo enlazado no; pasarse del peso avisa al guardar', function (): void {
    $used = fn (): int => (int) School::db()->table('files')->where('tenant_id', $this->school->tenant)->where('purpose', 'text')->sum('size_bytes');
    ($this->save)(['content' => ($this->withSaid)('[[audio:https://cdn.ejemplo.test/voz.mp3|voz]]')])->assertCreated();
    expect($used())->toBe(0);
    $audio = ($this->audio)();
    expect($used())->toBe(strlen($this->wav));

    School::db()->table('files')->where('tenant_id', $this->school->tenant)->where('id', $audio)->update(['size_bytes' => 21 * 1024 * 1024]);
    ($this->save)(['content' => ($this->withSaid)("[[audio:$audio|voz]]")])->assertUnprocessable()->assertJsonValidationErrors(['content.options.1.feedback' => 'pesa 21,0 MB']);
    ($this->save)(['explanation' => "Mira\n\n[[video:".Str::uuid().'|clase.mp4]]'])->assertUnprocessable()->assertJsonValidationErrors(['explanation' => 'ya no está']);
    // El límite de letras es de lo escrito: la dirección no cuenta
    ($this->save)(['content' => ($this->withSaid)(str_repeat('a', 490)."\n\n[[audio:https://cdn.ejemplo.test/voz.mp3|voz]]")])->assertCreated();
    ($this->save)(['content' => ($this->withSaid)(str_repeat('a', 501))])->assertUnprocessable()->assertJsonValidationErrors(['content.options.1.feedback' => 'hasta 500 letras']);
});

it('un video subido se entrega por partes, y un alumno no puede subir uno', function (): void {
    $mp4 = "\0\0\0\x18ftypmp42\0\0\0\0mp42isom".str_repeat("\0", 200);
    $send = fn () => $this->school->call('POST', '/text-files', ['file' => UploadedFile::fake()->createWithContent('clase.mp4', $mp4), 'kind' => 'video']);
    $video = $send()->assertCreated()->json('data.id');
    $this->school->call('GET', "/text-files/$video")->assertOk()->assertHeader('Content-Type', 'video/mp4')->assertHeader('Accept-Ranges', 'bytes');
    ($this->as)('ana');
    $send()->assertForbidden();
});

it('el formato propio lleva el audio dentro y vuelve igual en otra institución; en Excel no viaja y se avisa', function (): void {
    $audio = ($this->audio)();
    $said = "Fue la capital inca.\n\n[[audio:$audio|por que.wav]]";
    ($this->save)(['content' => ($this->withSaid)($said), 'explanation' => "Porque sí.\n\n[[audio:https://cdn.ejemplo.test/voz.mp3|voz]]"])->assertCreated();
    $export = fn (string $format): array => $this->school->call('GET', "/banks/{$this->bank}/export?format=$format")->assertOk()->json('data');
    [$native, $sheet, $moodle] = [$export('json'), $export('xlsx'), $export('xml')];
    expect($native['count'])->toBe(1)->and($native['text'])->not->toContain($audio)->toContain('[[audio:archivo-1|por que.wav]]')
        ->and(NativeFile::read($native['text'])[0]->error)->toBe('');
    // Moodle recibe el audio como archivo y el enlazado como un enlace
    expect($moodle['text'])->toContain('@@PLUGINFILE@@/archivo-1.wav')->toContain(base64_encode($this->wav))->toContain('https://cdn.ejemplo.test/voz.mp3')->not->toContain('[[audio');
    expect(simplexml_load_string($moodle['text']))->not->toBeFalse();

    $other = new School($this);
    $other->person('TEACHER', 'otro@ejemplo.test');
    $other->signIn('otro@ejemplo.test')->assertOk();
    $bank = $other->call('GET', '/bank')->json('data.id');
    $bring = fn (string $name, string $bytes) => $other->call('POST', "/banks/$bank/import", ['file' => UploadedFile::fake()->createWithContent($name, $bytes), 'save' => '1', 'repeated' => 'keep'])->assertOk()->json('data');
    $done = $bring('preguntas.json', $native['text']);
    expect($done['errors'])->toBe([])->and($done['ready'])->toHaveCount(1);
    $feedback = $other->call('GET', '/questions/'.$done['ready'][0]['id'])->json('data.content.options.1.feedback');
    expect($feedback)->toMatch('/^Fue la capital inca\.\n\n\[\[audio:[0-9a-f-]{36}\|por que\.wav\]\]$/')->not->toContain($audio);
    preg_match('/[0-9a-f-]{36}/', $feedback, $m);
    $other->call('GET', "/text-files/$m[0]")->assertOk();

    $done = $bring('preguntas.xlsx', base64_decode($sheet['text']));
    expect($done['errors'])->toBe([])->and(implode(' ', $done['ready'][0]['notes']))->toContain('Agrégalo otra vez');
    $data = $other->call('GET', '/questions/'.$done['ready'][0]['id'])->json('data');
    expect($data['content']['options'][1]['feedback'])->toBe('Fue la capital inca.')->and($data['explanation'])->toContain('https://cdn.ejemplo.test/voz.mp3');
});

it('antes de duplicar un curso se dice cuántos enlaces no se copian, y la copia conserva los audios', function (): void {
    $audio = ($this->audio)();
    $course = $this->school->call('POST', '/courses', ['title' => 'Curso'])->json('data.id');
    $bank = $this->school->call('GET', "/courses/$course/bank")->json('data.id');
    $topic = $this->school->call('POST', "/banks/$bank/topics", ['unit' => 'A', 'title' => 'B'])->json('topic_id');
    $this->school->call('GET', "/courses/$course/linked-media")->assertOk()->assertJsonPath('data.links', 0);
    $said = "[[audio:$audio|voz]]\n\n[[audio:https://cdn.ejemplo.test/voz.mp3|voz]]";
    $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single', ['content' => ($this->withSaid)($said)]))->assertCreated();
    $this->school->call('GET', "/courses/$course/linked-media")->assertOk()->assertJsonPath('data.links', 1);

    $copy = $this->school->call('POST', "/courses/$course/copy", ['title' => 'Otro'])->assertCreated()->json('data.id');
    $there = $this->school->call('GET', '/banks/'.$this->school->call('GET', "/courses/$copy/bank")->json('data.id').'/questions')->json('data.0.id');
    expect($this->school->call('GET', "/questions/$there")->json('data.content.options.1.feedback'))->toBe($said);
    ($this->as)('ana');
    $this->school->call('GET', "/courses/$course/linked-media")->assertForbidden();
});

it('un enlace caído se le avisa al docente una vez; uno que solo tarda, recién al tercer día, y nunca se sale a la red interna', function (): void {
    Cache::flush();
    $links = ['bien' => 'https://bien.test/a.mp3', 'caido' => 'https://caido.test/b.mp3', 'lento' => 'https://lento.test/c.mp3', 'privado' => 'https://privado.test/d.mp3', 'dentro' => 'https://dentro.test/e.mp3'];
    foreach ($links as $name => $url) {
        ($this->save)(['stem' => "Pregunta $name", 'explanation' => "Oye.\n\n[[audio:$url|voz]]"])->assertCreated();
    }
    Http::preventStrayRequests();
    Http::fake([
        'bien.test/*' => Http::response(), 'caido.test/*' => Http::response(status: 404), 'lento.test/*' => Http::response(status: 503),
        'privado.test/*' => Http::response(status: 302, headers: ['Location' => 'https://accounts.google.com/ServiceLogin']),
        'dentro.test/*' => Http::response(status: 302, headers: ['Location' => 'http://127.0.0.1/admin']),
    ]);
    $notices = fn () => School::db()->table('notifications')->where('tenant_id', $this->school->tenant)->where('user_id', $this->teacher)->where('template_code', 'QUESTIONS')->pluck('payload')->map(fn (string $p): array => json_decode($p, true))->all();
    $run = fn () => $this->app->call([new CheckLinks($this->school->tenant), 'handle']);

    $run();
    expect($notices())->toHaveCount(1)->and($notices()[0]['title'])->toBe('2 audios o videos enlazados dejaron de funcionar')
        ->and($notices()[0]['body'])->toContain('Pregunta caido')->toContain('Pregunta privado')->not->toContain('lento')->not->toContain('bien');
    Http::assertNotSent(fn ($request): bool => str_contains($request->url(), '127.0.0.1'));

    $run();
    expect($notices())->toHaveCount(1);
    $run();
    expect($notices())->toHaveCount(2)->and(implode(' ', array_column($notices(), 'body')))->toContain('Pregunta lento');
});

it('en una lámina, cada pieza se dice al colocarla y una sola vez; la clave no llega antes y el puntaje cuenta esa oportunidad', function (): void {
    $content = sampleContent('board');
    $content['elements'][2]['feedback'] = 'RESERVADO: el pez vive en el agua.';
    $id = ($this->save)(['content' => $content], 'board')->assertCreated()->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    ($this->as)('ana');
    $at = "/learn/courses/$course/items/$item";
    $question = $this->school->call('GET', $at)->assertOk()->assertDontSee('RESERVADO')->json('data.content.activity.questions.0');
    $by = collect($question['prompt']['elements']);
    $fish = $by->firstWhere('drawing', 'fish')['id'];
    $pond = $by->firstWhere('drawing', 'pond')['id'];
    $map = $by->firstWhere('text', 'Mapa')['id'];
    $heart = collect($question['prompt']['targets'])->first(fn (string $t): bool => $t !== $pond);
    $put = fn (string $piece, string $to) => $this->school->call('POST', "$at/questions/{$question['id']}/pieces", ['piece' => $piece, 'to' => $to])->assertOk()->json('data');

    expect($put($fish, 'inventado'))->toBeNull()
        ->and($put($map, $heart))->toBe(['right' => true, 'feedback' => '', 'hint' => ''])
        ->and($put($fish, $heart))->toBe(['right' => false, 'feedback' => 'RESERVADO: el pez vive en el agua.', 'hint' => HINT])
        // Probar otra vez ya no lo dice: saldría la respuesta sin saberla
        ->and($put($fish, $pond))->toBeNull();

    $done = $this->school->call('POST', "$at/questions/{$question['id']}", ['key' => (string) Str::uuid(), 'response' => ['places' => [$map => $heart, $fish => $heart]]])->assertOk()->json('data.result');
    expect($done['state'])->toBe('PARTIAL')->and($done['feedback'])->toBe(['RESERVADO: el pez vive en el agua.']);
    expect($put($fish, $pond))->toBeNull();
});

it('en un cuestionario que corrige al final no hay cómo preguntar por una pieza', function (): void {
    foreach (app('router')->getRoutes() as $route) {
        if (str_contains($route->uri(), 'quiz') && str_contains($route->uri(), 'pieces')) {
            throw new LogicException($route->uri());
        }
    }
    ($this->save)([], 'label_image')->assertCreated();
    $preview = $this->school->call('POST', '/questions/preview', [...question($this->topic, 'label_image'), 'seed' => 5])->assertOk()->json('data.prompt');
    $motor = collect($preview['labels'])->firstWhere('text', 'Motor')['id'];
    $point = collect($preview['points'])->firstWhere('x', 30)['id'];
    $this->school->call('POST', '/questions/preview', [...question($this->topic, 'label_image'), 'seed' => 5, 'piece' => ['id' => $motor, 'to' => $point]])->assertOk()->assertJsonPath('data.piece.right', true)->assertJsonPath('data.result', null);
});

it('después de un fallo, con uno o dos lugares ya no se dice nada más; con cuatro, hasta tres', function (array $roles, array $asks, array $told): void {
    $elements = array_map(fn (string $role, int $i): array => ['key' => "e$i", 'type' => 'text', 'text' => "Cosa $i", 'x' => 10 + $i * 5, 'y' => 50, 'size' => 7,
        'role' => explode(':', $role)[0], 'to' => isset(explode(':', $role)[1]) ? 'e'.explode(':', $role)[1] : null], $roles, array_keys($roles));
    $id = ($this->save)(['content' => ['background' => 'white', 'image' => null, 'elements' => $elements]], 'board')->assertCreated()->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    ($this->as)('ana');
    $at = "/learn/courses/$course/items/$item";
    $question = $this->school->call('GET', $at)->json('data.content.activity.questions.0');
    $by = collect($question['prompt']['elements'])->pluck('id', 'text');
    $got = array_map(fn (array $ask): ?bool => $this->school->call('POST', "$at/questions/{$question['id']}/pieces", ['piece' => $by["Cosa $ask[0]"], 'to' => $ask[1] === null ? '' : $by["Cosa $ask[1]"]])->assertOk()->json('data.right'), $asks);
    expect($got)->toBe($told);
})->with([
    'solo tocar' => [['correct', 'correct', 'wrong', 'wrong'], [[0, null], [2, null], [1, null], [3, null]], [true, false, null, null]],
    'un lugar' => [['target', 'move', 'wrong', 'wrong', 'move'], [[2, 0], [3, 0], [1, 0]], [false, null, null]],
    'dos lugares' => [['target', 'target', 'move:0', 'move:1', 'move:1'], [[3, 1], [2, 1], [4, 0]], [true, false, null]],
    'cuatro lugares' => [['target', 'target', 'target', 'target', 'move:0', 'move:1', 'move:2', 'move:3'], [[4, 1], [5, 2], [6, 3], [7, 0]], [false, false, false, null]],
]);

it('la revisión de enlaces de una institución no calla a otra', function (): void {
    Cache::flush();
    Http::preventStrayRequests();
    Http::fake(['caido.test/*' => Http::response(status: 404)]);
    $said = ['explanation' => "Oye.\n\n[[audio:https://caido.test/a.mp3|voz]]"];
    ($this->save)($said)->assertCreated();
    $other = new School($this);
    $other->person('TEACHER', 'otro@ejemplo.test');
    $other->signIn('otro@ejemplo.test')->assertOk();
    $bank = $other->call('GET', '/bank')->json('data.id');
    $topic = $other->call('POST', "/banks/$bank/topics", ['unit' => 'A', 'title' => 'B'])->json('topic_id');
    $other->call('POST', "/banks/$bank/questions", question($topic, 'single', ['content' => ($this->withSaid)('No.'), ...$said]))->assertCreated();
    foreach ([$this->school, $other] as $school) {
        $this->app->call([new CheckLinks($school->tenant), 'handle']);
        expect(School::db()->table('notifications')->where('tenant_id', $school->tenant)->where('template_code', 'QUESTIONS')->count())->toBe(1);
    }
});

it('un enlace que contesta mal sin pedir el archivo, o un Vimeo que solo se ve en algunos sitios, no está caído', function (): void {
    Http::preventStrayRequests();
    Http::fake(fn ($request) => match (true) {
        str_contains($request->url(), 'vimeo.com') => Http::response(status: 403),
        str_contains($request->url(), 'youtube.com') => Http::response(status: 403),
        str_contains($request->url(), 'falta') => Http::response(status: 404),
        default => Http::response(status: $request->method() === 'HEAD' ? 404 : 200),
    });
    $probe = new ProbeLink;
    expect($probe('https://raro.test/a.mp3'))->toBeTrue()->and($probe('https://raro.test/falta.mp3'))->toBeFalse()
        ->and($probe('https://vimeo.com/123456789'))->toBeTrue()->and($probe('https://youtu.be/abcdefghijk'))->toBeFalse();
});
