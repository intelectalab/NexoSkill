<?php

declare(strict_types=1);

use App\Modules\Questions\Application\Import\NativeFile;
use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake('files');
    config(['filesystems.files_disk' => 'files']);
    /** Entra el docente de esa institución y se queda con su banco. */
    $this->enter = function (?School $school = null): void {
        $this->school = $school ?? new School($this);
        $this->teacher = $school === null ? $this->school->person('TEACHER', 'docente@ejemplo.test') : null;
        $this->school->signIn('docente@ejemplo.test')->assertOk();
        $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    };
    ($this->enter)();
    $this->bring = fn (array|string $file, array $more = []): TestResponse => $this->school->call('POST', "/banks/{$this->bank}/import",
        ['file' => UploadedFile::fake()->createWithContent('banco.json', is_string($file) ? $file : json_encode($file, JSON_THROW_ON_ERROR)), ...$more]);
    $this->take = fn (int $from = 0): array => $this->school->call('GET', "/banks/{$this->bank}/export?format=json&from=$from")->assertOk()->json('data');
    $this->native = fn (array ...$questions): array => ['format' => NativeFile::FORMAT, 'version' => 1, 'questions' => array_map(fn (array $q): array => ['kind' => 'numeric', 'stem' => '¿Cuánto es 2 + 2?', 'content' => ['value' => '4'], ...$q], $questions)];
    $this->rows = fn (string $table) => School::db()->table($table)->where('tenant_id', $this->school->tenant);
});

function nativePicture(int $red = 200): string
{
    $image = imagecreatetruecolor(150, 100);
    imagefill($image, 0, 0, (int) imagecolorallocate($image, $red, 40, 40));
    ob_start();
    imagewebp($image);

    return (string) ob_get_clean();
}

/** Un segundo de silencio. */
function nativeSound(): string
{
    return 'RIFF'.pack('V', 8036).'WAVEfmt '.pack('VvvVVvv', 16, 1, 1, 8000, 8000, 1, 8).'data'.pack('V', 8000).str_repeat("\x80", 8000);
}

it('todos los tipos salen, entran en otra institución sin perder nada y sin nombrar nada de la primera', function (): void {
    Queue::fake();
    School::$audio = $this->school->file($this->teacher);
    School::$image = $this->school->picture($this->teacher);
    Storage::disk('files')->put(School::$audio, nativeSound());
    Storage::disk('files')->put(School::$image, $picture = nativePicture());
    ($this->rows)('files')->where('id', School::$image)->update(['checksum' => hash('sha256', $picture)]);
    $topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Ciencias', 'title' => 'De todo'])->json('topic_id');
    foreach (KindCatalog::codes() as $kind) {
        $this->school->call('POST', "/banks/{$this->bank}/questions", question($topic, $kind, ['level' => 3]))->assertCreated();
    }
    $this->school->call('POST', "/banks/{$this->bank}/questions", question($topic, 'single', ['stem' => 'Mira [[figura 1]] y responde', 'case' => 'Un caso', 'exam_only' => true, 'figures' => [['image' => ['id' => School::$image, 'ratio' => 1.5]]]]))->assertCreated();
    $out = ($this->take)();
    $all = count(KindCatalog::codes()) + 1;
    expect($out)->toMatchArray(['name' => 'preguntas-nexoskill.json', 'count' => $all, 'left_out' => [], 'next' => null])
        // Ni un identificador, ni una ruta
        ->and(preg_match('/[0-9a-f]{8}-[0-9a-f]{4}-/', $out['text']))->toBe(0)->and($out['text'])->not->toContain($this->school->tenant);

    // En la misma, todas son repetidas
    expect(($this->bring)($out['text'])->assertOk()->json('data'))->toMatchArray(['errors' => [], 'ready' => [], 'repeated' => $all]);

    $first = $this->school;
    ($this->enter)();
    expect($this->school->tenant)->not->toBe($first->tenant);
    $seen = ($this->bring)($out['text'])->assertOk()->json('data');
    // Las imágenes ya dicen quién las hizo: no se pregunta
    expect($seen['errors'])->toBe([])->and($seen['ready'])->toHaveCount($all)->and($seen['images'])->toBe(0);
    $spots = collect($seen['ready'])->firstWhere('kind', 'hotspot');
    expect($spots['preview']['prompt']['image'] ?? null)->toMatchArray(['alt' => 'Un corazón']);

    $done = ($this->bring)($out['text'], ['save' => '1', 'publish' => '1'])->assertOk()->json('data');
    expect($done['errors'])->toBe([])->and($done['ready'])->toHaveCount($all);
    // Con audio esperan al antivirus
    expect(($this->rows)('questions')->where('status', 'DRAFT')->count())->toBe(3)
        ->and(($this->rows)('file_annotations')->get(['alt_text', 'author', 'license', 'source'])->map(fn ($r): array => (array) $r)->all())->toBe([['alt_text' => 'Un corazón', 'author' => 'Rosa Quispe', 'license' => 'CC_BY', 'source' => 'https://ejemplo.test/corazon']]);
    ($this->rows)('files')->update(['scan_status' => 'CLEAN']);

    // Y vuelve a salir igual, letra por letra; la imagen se rehace, así que se mira aparte
    $plain = function (string $text): array {
        $data = json_decode($text, true);
        $data['files'] = array_map(fn (array $f): array => array_diff_key($f, ['data' => 1, 'print' => 1]), $data['files']);

        return $data;
    };
    $again = ($this->take)();
    expect($plain($again['text']))->toEqual($plain($out['text']));
    expect(($this->bring)($again['text'])->json('data.repeated'))->toBe($all);
    // Deshacer se lleva las que siguen en borrador y archiva nada ajeno
    $this->school->call('DELETE', "/banks/{$this->bank}/imports/{$done['import']}")->assertOk();
    expect(($this->take)()['count'])->toBe(0);
});

it('tocar una variable en el archivo cambia la pregunta, y una rota se rechaza diciendo cuál y por qué', function (): void {
    $quantity = ['kind' => 'quantity', 'stem' => 'El triple de {a}', 'category' => ['Álgebra', 'Múltiplos'], 'level' => 2, 'content' => ['variables' => [['name' => 'a', 'from' => 7, 'to' => 7, 'step' => 1]], 'formula' => '3*a', 'sobra' => ['x' => 1]]];
    $bad = [
        [['kind' => 'integral_doble'], 'NexoSkill no tiene el tipo «integral_doble».'],
        [['kind' => 'multi_stage', 'content' => ['stages' => [['text' => 'Área', 'formula' => '4*'], ['text' => 'Costo', 'formula' => '5']]]], '«stages.0.formula»: '],
        [['stem' => ''], '«stem»: Escribe la pregunta'],
        [['content' => 'nada'], '«content»: '],
        [['kind' => 'hotspot', 'content' => ['image' => ['id' => School::$image, 'ratio' => 1.5], 'spots' => []]], 'No viene en el archivo la imagen.'],
        [['kind' => 'dictation', 'content' => ['audio' => ['file' => '../../etc/passwd'], 'text' => 'Hola']], 'No viene en el archivo el audio «../../etc/passwd».'],
        [['images' => ['rota']], 'La imagen «rota» no se puede abrir.'],
        [['category' => array_fill(0, 9, 'x')], 'Las categorías admiten'],
        [['content' => ['value' => ['a' => ['b' => 1]]]], '«value»: '],
    ];
    $file = [...($this->native)($quantity, ...array_column($bad, 0)), 'files' => ['rota' => ['type' => 'image', 'data' => base64_encode('<svg onload=alert(1)>')]]];
    $done = ($this->bring)($file, ['save' => '1'])->assertOk()->json('data');
    expect(array_column($done['errors'], 'number'))->toBe(range(2, 10))->and($done['ready'])->toHaveCount(1);
    foreach ($bad as $i => [, $why]) {
        expect($done['errors'][$i]['message'])->toStartWith($why);
    }
    $saved = $this->school->call('GET', "/questions/{$done['ready'][0]['id']}")->json('data');
    expect($saved['content']['variables'][0]['from'])->toBe(7)->and($saved['content'])->not->toHaveKey('sobra')->and($saved['level'])->toBe(2)
        ->and(($this->rows)('skills')->orderBy('title')->pluck('title')->all())->toBe(['Álgebra', 'Múltiplos']);
    // Cambiada, es otra
    $quantity['content']['variables'][0]['to'] = 9;
    $quantity['content']['formula'] = '3*a + 1';
    expect(($this->bring)(($this->native)($quantity), ['save' => '1'])->json('data.ready'))->toHaveCount(1);
});

it('el archivo es de un tercero: lo que no cabe o no se entiende se dice, y no se guarda nada', function (string $text, string $why): void {
    expect(($this->bring)($text)->assertUnprocessable()->json('errors.file.0'))->toContain($why)
        ->and(($this->rows)('questions')->count())->toBe(0);
})->with([
    'cortado' => ['{"format":"nexoskill-preguntas","questions":[{"kind":"tf"', 'mal escrito o incompleto'],
    'de otra cosa' => ['{"name":"paquete","kind":1}', 'No es un archivo de preguntas de NexoSkill'],
    'de una versión que viene' => ['{"format":"nexoskill-preguntas","version":2,"questions":[]}', 'versión más nueva'],
    'muy hondo' => [str_repeat('[', 5000).str_repeat(']', 5000), 'mal escrito o incompleto'],
    'demasiados datos' => ['{"questions":['.str_repeat('0,', 300001).'0]}', 'demasiados datos'],
    'demasiadas preguntas' => ['{"questions":['.str_repeat('{},', 500).'{}]}', 'más de 500'],
    'ninguna' => ['{"questions":[]}', 'no tiene preguntas'],
]);

it('se puede pegar lo que contestó una IA, con sus comillas de código', function (): void {
    $text = "```json\n".json_encode([['kind' => 'interval', 'stem' => "Resuelve\u{0000} x > 2", 'content' => ['low' => '2', 'high' => 'inf', 'with_low' => false]]])."\n```";
    $this->school->call('POST', "/banks/{$this->bank}/import", ['text' => $text, 'save' => true])->assertOk()->assertJsonPath('data.ready.0.kind', 'interval')->assertJsonPath('data.errors', []);
    expect(($this->rows)('questions')->count())->toBe(1);

    // La que falla vuelve como venía: se corrige ahí mismo, sola o con otras debajo
    $wrong = $this->school->call('POST', "/banks/{$this->bank}/import", ['text' => json_encode([['kind' => 'numeric', 'stem' => '¿Cuánto?', 'content' => ['value' => 'x']]])])->json('data.errors.0.before');
    expect($wrong)->toContain('"value": "x"');
    $right = str_replace('"x"', '"7"', $wrong);
    $this->school->call('POST', "/banks/{$this->bank}/import", ['text' => $right])->assertOk()->assertJsonCount(1, 'data.ready');
    $this->school->call('POST', "/banks/{$this->bank}/import", ['text' => "$right\n\n$wrong"])->assertOk()->assertJsonCount(1, 'data.ready')->assertJsonCount(1, 'data.errors');
});

it('una imagen sin autor lo pregunta, y con él se guarda una sola vez', function (): void {
    $file = [...($this->native)(['images' => ['imagen-1']], ['stem' => '¿Y 2 + 3?', 'content' => ['value' => '5'], 'images' => ['imagen-1']]), 'files' => ['imagen-1' => ['type' => 'image', 'alt' => 'Un plano', 'data' => base64_encode(nativePicture())]]];
    ($this->bring)($file)->assertOk()->assertJsonPath('data.images', 1);
    ($this->bring)($file, ['save' => '1'])->assertJsonValidationErrors('image_author');
    ($this->bring)($file, ['save' => '1', 'image_author' => 'Rosa', 'image_license' => 'OWN'])->assertOk()->assertJsonCount(2, 'data.ready');
    expect(($this->rows)('file_annotations')->pluck('author')->all())->toBe(['Rosa']);
});

it('cada tipo dice sus campos y sus reglas, y su ejemplo se puede traer tal cual', function (): void {
    /** @var array<string, array<string, mixed>> $samples */
    $samples = json_decode((string) file_get_contents(base_path('frontend/src/questions/samples.json')), true);
    $questions = [];
    foreach (KindCatalog::codes() as $kind) {
        $about = $this->school->call('GET', "/questions/kinds/$kind/rules")->assertOk()->json('data');
        expect($about['fields'])->not->toBe([])->and($about['rules'])->not->toBe([]);
        isset($samples[$kind]['content']['audio']) || $questions[] = ['kind' => $kind, ...$samples[$kind]];
    }
    expect($this->school->call('GET', '/questions/kinds/multi_stage/rules')->json('data.fields'))->toMatchArray(['stages' => 'obligatorio, lista, desde 2 elementos, hasta 8 elementos', 'stages[].text' => 'obligatorio, texto, hasta 500 letras'])
        ->and($this->school->call('GET', '/questions/kinds/multi_stage/rules')->json('data.rules'))->toContain('stages: Escribe de 2 a 8 etapas.')
        ->and($this->school->call('GET', '/questions/kinds/hotspot/rules')->json('data.fields.image'))->toContain('{"file": "imagen-1"}');
    $this->school->call('GET', '/questions/kinds/inventado/rules')->assertNotFound();
    // Como lo hace el navegador: cada dibujo del ejemplo va dentro del archivo
    $files = [];
    $pack = function (array $data) use (&$pack, &$files): array {
        foreach ($data as $key => $value) {
            if ($key === 'image' && is_array($value)) {
                $files[$name = 'imagen-'.substr($value['id'], -2)] = ['type' => 'image', 'alt' => $name, 'author' => 'NexoSkill', 'license' => 'OWN', 'data' => base64_encode(nativePicture((int) substr($value['id'], -2) * 20))];
                $data[$key] = ['file' => $name];
            } elseif (is_array($value)) {
                $data[$key] = $pack($value);
            }
        }

        return $data;
    };
    $seen = ($this->bring)([...($this->native)(...array_map($pack, $questions)), 'files' => $files])->assertOk()->json('data');
    expect($seen['errors'])->toBe([])->and($seen['ready'])->toHaveCount(count($questions));
});

it('en segundo plano también se lee, y quien no edita el banco no lo saca', function (): void {
    $text = json_encode(($this->native)([]), JSON_THROW_ON_ERROR);
    $id = $this->school->call('POST', "/banks/{$this->bank}/readings", ['file' => UploadedFile::fake()->createWithContent('banco.JSON', $text), 'batch' => (string) Str::uuid(), 'size' => 1])->assertCreated()->json('data.id');
    $this->school->call('GET', "/banks/{$this->bank}/readings/$id")->assertOk()->assertJsonPath('data.ready.0.kind', 'numeric');
    $this->school->call('POST', "/banks/{$this->bank}/import", ['reading' => $id, 'save' => true])->assertOk()->assertJsonPath('data.saved', true);

    $this->school->person('STUDENT', 'ana@ejemplo.test');
    $this->school->call('DELETE', '/session');
    $this->school->signIn('ana@ejemplo.test')->assertOk();
    $this->school->call('GET', "/banks/{$this->bank}/export?format=json")->assertForbidden();
    $this->school->call('GET', '/questions/kinds/tf/rules')->assertForbidden();
});

it('un banco grande sale en varios archivos, y cada uno se puede volver a traer', function (): void {
    $many = fn (int $from, int $to): array => ($this->native)(...array_map(fn (int $n): array => ['stem' => "¿Cuánto es $n + 0?", 'content' => ['value' => (string) $n]], range($from, $to)));
    ($this->bring)($many(1, 500), ['save' => '1'])->assertOk()->assertJsonPath('data.errors', []);
    ($this->bring)($many(501, 502), ['save' => '1'])->assertOk();
    $first = ($this->take)();
    $second = ($this->take)($first['next']);
    expect([$first['count'], $first['next'], $second['count'], $second['next'], $second['name']])->toBe([500, 500, 2, null, 'preguntas-nexoskill-desde-501.json']);
    ($this->bring)($first['text'])->assertOk()->assertJsonPath('data.repeated', 500);
});
