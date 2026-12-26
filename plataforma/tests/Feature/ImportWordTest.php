<?php

declare(strict_types=1);

use App\Modules\Questions\Application\Import\ImportQuestions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake('files');
    config(['filesystems.files_disk' => 'files']);
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->word = fn (string $body, array $more = [], array $files = [], string $name = 'Examen_final.docx'): TestResponse => $this->school->call('POST', "/banks/{$this->bank}/import", ['file' => UploadedFile::fake()->createWithContent($name, word($body, $files)), ...$more]);
    $this->questions = fn (): array => array_map(fn (array $q): array => $this->school->call('GET', "/questions/{$q['id']}")->json('data'), $this->school->call('GET', "/banks/{$this->bank}/questions")->json('data'));
});

/** Un párrafo: «list» es su numeración, y «look» cómo se ve el texto. */
function line(string $text, string $list = '', string $look = '', string $inside = ''): string
{
    return '<w:p>'.($list === '' ? '' : "<w:pPr><w:numPr><w:ilvl w:val=\"0\"/><w:numId w:val=\"$list\"/></w:numPr></w:pPr>").'<w:r>'.($look === '' ? '' : "<w:rPr>$look</w:rPr>").'<w:t xml:space="preserve">'.htmlspecialchars($text).'</w:t></w:r>'.$inside.'</w:p>';
}

/** @param array<string, string> $files */
function word(string $body, array $files = []): string
{
    $open = '<?xml version="1.0" encoding="UTF-8"?>';
    $w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    $list = fn (int $id, string $format): string => "<w:abstractNum w:abstractNumId=\"$id\"><w:lvl w:ilvl=\"0\"><w:start w:val=\"1\"/><w:numFmt w:val=\"$format\"/></w:lvl></w:abstractNum>";
    // 1 y 4: letras; 2: viñetas; 3: números; 5: letras que empiezan en C
    $numbering = "$open<w:numbering $w>".$list(1, 'upperLetter').$list(2, 'bullet').$list(3, 'decimal').$list(4, 'lowerLetter')
        .implode('', array_map(fn (int $n): string => "<w:num w:numId=\"$n\"><w:abstractNumId w:val=\"$n\"/></w:num>", [1, 2, 3, 4]))
        .'<w:num w:numId="5"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"/></w:lvlOverride></w:num>'
        .'<w:num w:numId="6"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num></w:numbering>';
    $styles = "$open<w:styles $w><w:style w:type=\"paragraph\" w:styleId=\"Titulo1\"><w:name w:val=\"heading 1\"/><w:pPr><w:outlineLvl w:val=\"0\"/></w:pPr></w:style></w:styles>";
    $links = $open.'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        .implode('', array_map(fn (int $i, string $name): string => "<Relationship Id=\"foto$i\" Type=\"image\" Target=\"media/$name\"/>", array_keys(array_keys($files)), array_keys($files))).'</Relationships>';
    $path = (string) tempnam(sys_get_temp_dir(), 'word');
    $zip = new ZipArchive;
    $zip->open($path, ZipArchive::OVERWRITE);
    $zip->addFromString('word/document.xml', "$open<w:document $w xmlns:m=\"http://schemas.openxmlformats.org/officeDocument/2006/math\" xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:wp=\"http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing\"><w:body>$body</w:body></w:document>");
    $zip->addFromString('word/numbering.xml', $numbering);
    $zip->addFromString('word/styles.xml', $styles);
    $zip->addFromString('word/_rels/document.xml.rels', $links);
    foreach ($files as $name => $bytes) {
        $zip->addFromString("word/media/$name", $bytes);
    }
    $zip->close();
    $bytes = (string) file_get_contents($path);
    unlink($path);

    return $bytes;
}

function photo(int $i, string $alt = ''): string
{
    return "<w:r><w:drawing><wp:inline><wp:docPr id=\"1\" name=\"Imagen\" descr=\"$alt\"/><a:blip r:embed=\"foto$i\"/></wp:inline></w:drawing></w:r>";
}

function png(int $red = 200): string
{
    $image = imagecreatetruecolor(90, 60);
    imagefill($image, 0, 0, (int) imagecolorallocate($image, $red, 40, 40));
    ob_start();
    imagepng($image);

    return (string) ob_get_clean();
}

const BOLD = '<w:b/>';
const YELLOW = '<w:highlight w:val="yellow"/>';
const RED = '<w:color w:val="FF0000"/>';

it('lee las letras que Word pone solas, aunque no estén escritas', function (): void {
    $body = line('¿Capital del Perú?', '3').line('Cusco', '1').line('Lima', '1').line('Todas las anteriores', '1').line('ANSWER: B')
        // Sin línea vacía, con las letras otra vez desde la A y una letra que el docente también escribió
        .line('¿Cuál es un metal?', '3').line('A) Hierro', '6').line('Agua', '6').line('RESPUESTA: a');
    $read = ($this->word)($body)->assertOk()->json('data');
    expect($read['errors'])->toBe([])
        ->and(array_column($read['ready'], 'name'))->toBe(['¿Capital del Perú?', '¿Cuál es un metal?'])
        ->and($read['ready'][0]['topic'])->toBe('Examen final')
        ->and($read['ready'][0]['shown']['lines'])->toBe([['text' => 'Cusco', 'right' => false], ['text' => 'Lima', 'right' => true], ['text' => 'Todas las anteriores', 'right' => false]])
        ->and($read['ready'][0]['traits'])->toContain('LAST')
        ->and($read['ready'][1]['shown']['lines'][0])->toBe(['text' => 'Hierro', 'right' => true]);
});

it('la correcta puede venir en negrita, resaltada, de color o con asterisco', function (string $right): void {
    $read = ($this->word)(line('¿Capital del Perú?').line('Cusco', '2').$right.line('Ica', '2'))->json('data');
    expect($read['errors'])->toBe([])->and(array_column($read['ready'][0]['shown']['lines'], 'right'))->toBe([false, true, false])
        ->and($read['ready'][0]['before'])->toBe("¿Capital del Perú?\n- Cusco\n- Lima *\n- Ica");
})->with([
    'negrita' => fn () => line('Lima', '2', BOLD),
    'resaltado' => fn () => line('Lima', '2', YELLOW),
    'color' => fn () => line('Lima', '2', RED),
    'negrita y color' => fn () => line('Lima', '2', BOLD.RED),
    'asterisco' => fn () => line('Lima *', '2'),
]);

it('si no está claro cuál es la correcta, queda por revisar: nunca la elige', function (string $body, string $message): void {
    $read = ($this->word)($body)->json('data');
    expect($read['ready'])->toBe([])->and($read['errors'])->toHaveCount(1)->and($read['errors'][0]['message'])->toContain($message);
})->with([
    'dos señales distintas' => fn () => [line('¿Capital?').line('Cusco', '2', BOLD).line('Lima', '2', RED).line('Ica', '2'), 'marcadas de una forma y otras de otra'],
    'la negrita y la letra no coinciden' => fn () => [line('¿Capital?').line('Cusco', '1', BOLD).line('Lima', '1').line('ANSWER: B'), 'no coinciden'],
    'todas en negrita' => fn () => [line('¿Capital?').line('Cusco', '2', BOLD).line('Lima', '2', BOLD), 'No marcaste la correcta'],
    'sus letras empiezan en C' => fn () => [line('¿Capital?').line('Cusco', '5').line('Lima', '5').line('ANSWER: D'), 'no empiezan en A'],
]);

it('trae las imágenes, tablas y fórmulas de Word', function (): void {
    $m = fn (string $inside): string => "<m:oMath>$inside</m:oMath>";
    $r = fn (string $text): string => "<m:r><m:t>$text</m:t></m:r>";
    $formula = $m("<m:f><m:num>{$r('1')}</m:num><m:den>{$r('2')}</m:den></m:f>".$r('π').'<m:sSup><m:e>'.$r('r').'</m:e><m:sup>'.$r('2').'</m:sup></m:sSup><m:rad><m:deg/><m:e>'.$r('x+1').'</m:e></m:rad>');
    $cell = fn (string $text): string => '<w:tc>'.line($text).'</w:tc>';
    $table = '<w:tbl><w:tr>'.$cell('Mes').$cell('Ventas').'</w:tr><w:tr>'.$cell('Enero').$cell('12').'</w:tr></w:tbl>';
    $body = line('¿Cuánto vale ', '', '', $formula).line('', '', '', photo(0, 'Un círculo')).$table.line('Uno', '2', BOLD).line('Dos', '2');
    $files = ['circulo.png' => png()];
    $one = ($this->word)($body, [], $files)->assertOk()->json('data.ready.0');
    expect($one['kept'])->toEqualCanonicalizing(['FORMULA', 'IMAGE', 'TABLE'])
        ->and($one['shown']['stem'])->toBe("¿Cuánto vale \\(\\frac{1}{2}\\pi r^{2}\\sqrt{x+1}\\)\n\n[[figura 1]]\n\n| Mes | Ventas |\n| Enero | 12 |")
        ->and($one['images'])->toBe(1);

    ($this->word)($body, ['save' => true, 'level' => 2, 'image_author' => 'Ana Ruiz', 'image_license' => 'OWN'], $files)->assertOk();
    $saved = ($this->questions)();
    expect($saved)->toHaveCount(1)->and(json_encode($saved[0]))->toContain('Un c\u00edrculo');
});

it('dice lo que no puede traer', function (): void {
    $body = line('¿Qué figura es esta?', '', '', photo(0)).line('Uno', '2', BOLD).line('Dos', '2').line('')
        .line('¿Cuál es el triángulo?').line('', '2', '', photo(1)).line('Otro', '2', BOLD);
    $read = ($this->word)($body, [], ['dibujo.wmf' => 'no es una foto', 'triangulo.png' => png()])->json('data');
    expect($read['ready'])->toHaveCount(1)
        ->and(implode(' ', $read['ready'][0]['notes']))->toContain('no se puede traer')
        ->and($read['errors'][0]['message'])->toContain('lleva una imagen');
});

it('un título no es una pregunta, y una indicación queda por revisar', function (): void {
    $title = '<w:p><w:pPr><w:pStyle w:val="Titulo1"/></w:pPr><w:r><w:t>Examen de historia</w:t></w:r></w:p>';
    $read = ($this->word)($title.line('').line('Duración 60 minutos').line('').line('Explica qué fue la República.').line('').line('El sol es una estrella.').line('Verdadero'))->json('data');
    expect(array_column($read['ready'], 'kind'))->toBe(['essay', 'tf'])
        ->and($read['errors'])->toHaveCount(1)->and($read['errors'][0]['message'])->toContain('No parece una pregunta');
});

it('el Word y su copia en TXT son las mismas preguntas', function (): void {
    ($this->word)(line('¿Capital del Perú?').line('Cusco', '1').line('Lima', '1').line('ANSWER: B'), ['save' => true, 'level' => 1])->assertOk();
    $again = $this->school->call('POST', "/banks/{$this->bank}/import", ['file' => UploadedFile::fake()->createWithContent('copia.txt', "¿Capital del Perú?\r\nA. Cusco\r\nB. Lima\r\nANSWER: B")])->json('data');
    expect($again['ready'])->toBe([])->and($again['repeated'])->toBe(1);
});

it('un Word dañado o que no lo es se rechaza con su motivo', function (string $bytes, string $message): void {
    $answer = $this->school->call('POST', "/banks/{$this->bank}/import", ['file' => UploadedFile::fake()->createWithContent('examen.docx', $bytes)]);
    expect($answer->status())->toBe(422)->and($answer->json('errors.file.0'))->toContain($message);
})->with([
    'no es un Word' => ['hola', 'guárdalo de nuevo'],
    'con notas de alumnos' => fn () => [word(line('¿Capital?').line('Lima', '2', BOLD).line('Ica', '2').'<w:tbl><w:tr><w:tc>'.line('Apellidos y nombres').'</w:tc><w:tc>'.line('Nota').'</w:tc></w:tr><w:tr><w:tc>'.line('Ana Ruiz').'</w:tc><w:tc>'.line('15').'</w:tc></w:tr></w:tbl>'), 'lista de alumnos'],
    'sin preguntas' => fn () => [word(line('')), 'no tiene preguntas'],
]);

it('la plantilla de Word que se descarga se puede subir tal cual', function (): void {
    $path = (string) tempnam(sys_get_temp_dir(), 'plantilla');
    file_put_contents($path, $this->school->call('GET', '/questions/import/template?format=docx')->assertOk()->baseResponse->getFile()->getContent());
    $found = ImportQuestions::open($path, 'docx');
    expect(array_map(fn ($f): ?string => $f->data['kind'] ?? null, $found))->toBe(['single', 'tf', 'multi', 'numeric']);
});
