<?php

declare(strict_types=1);

use App\Modules\Questions\Application\Import\ImportQuestions;
use App\Modules\Questions\Application\Import\QuestionText;
use App\Modules\Questions\Application\Import\Traits;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\OptionOrder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Random\Engine\Mt19937;
use Random\Randomizer;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake('files');
    config(['filesystems.files_disk' => 'files']);
    $this->school = new School($this);
    $this->teacher = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->signIn('docente@ejemplo.test')->assertOk();
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->file = fn (string $content, string $name = 'Examen_final.xml', array $more = []): TestResponse => $this->school->call('POST', "/banks/{$this->bank}/import", ['file' => UploadedFile::fake()->createWithContent($name, $content), ...$more]);
    $this->paste = fn (string $text, array $more = []): TestResponse => $this->school->call('POST', "/banks/{$this->bank}/import", ['text' => $text, ...$more]);
    $this->table = fn (string $name) => School::db()->table($name)->where('tenant_id', $this->school->tenant);
    $this->questions = fn (): array => array_map(fn (array $q): array => $this->school->call('GET', "/questions/{$q['id']}")->json('data'), $this->school->call('GET', "/banks/{$this->bank}/questions")->json('data'));
});

function drawing(int $red = 200): string
{
    $image = imagecreatetruecolor(90, 60);
    imagefill($image, 0, 0, (int) imagecolorallocate($image, $red, 40, 40));
    ob_start();
    imagepng($image);

    return base64_encode((string) ob_get_clean());
}

/** Una pregunta de Moodle. */
function asked(string $type, string $text, string $inside = '', string $files = ''): string
{
    return "<question type=\"$type\"><name><text>Nombre cortado…</text></name><questiontext format=\"html\"><text><![CDATA[$text]]></text>$files</questiontext>$inside</question>";
}

function chosen(string $right, string ...$wrong): string
{
    return "<answer fraction=\"100\"><text><![CDATA[$right]]></text></answer>".implode('', array_map(fn (string $w): string => "<answer fraction=\"0\"><text><![CDATA[$w]]></text></answer>", $wrong));
}

function engineering(): string
{
    $set = fn (string $name, string $min, string $max, string $decimals, int ...$values): string => "<dataset_definition><name><text>$name</text></name><minimum><text>$min</text></minimum><maximum><text>$max</text></maximum><decimals><text>$decimals</text></decimals><dataset_items>"
        .implode('', array_map(fn (int $v): string => "<dataset_item><number>1</number><value>$v</value></dataset_item>", $values)).'</dataset_items></dataset_definition>';
    $unit = fn (string $name): string => "<units><unit><multiplier>1000</multiplier><unit_name>otra</unit_name></unit><unit><multiplier>1</multiplier><unit_name>$name</unit_name></unit></units>";
    $picture = '<file name="viga 1.png" path="/" encoding="base64">'.drawing().'</file>';

    return '<?xml version="1.0" encoding="UTF-8"?><quiz><question type="category"><category><text>$module$/top/Por defecto en Resistencia</text></category></question>'
        .asked('multichoice', '<p>Halla \(M=\frac{P*L}{4}\) si $$P&lt;20$$ y <b>L</b> = 6*2.</p>', chosen('\[\sqrt[3]{x}\]', '\(2\)'))
        .asked('multichoice', '<p>Mira <img src="@@PLUGINFILE@@/viga%201.png" alt="Viga apoyada"> y responde.</p>', chosen('Sí', 'No'), $picture)
        .asked('truefalse', '<p>La viga está fija.<img src="@@PLUGINFILE@@/viga%201.png"></p>', '<answer fraction="100"><text>true</text></answer><answer fraction="0"><text>false</text></answer>', $picture)
        .asked('multichoice', '<table><thead><tr><th>P</th><th>L | m</th></tr></thead><tbody><tr><td>\(|x|\)</td><td>6</td></tr></tbody></table><p>¿Cuánto es?</p>', chosen('120', '26'))
        .asked('numerical', 'Pasa 12500 N a kN.', '<answer fraction="100"><text>12.5</text><tolerance>0.1</tolerance></answer>'.$unit('kN'))
        .asked('numerical', '¿Cuántas bolsas?', '<answer fraction="100"><text>10</text><tolerance>0</tolerance></answer>'.$unit('bolsas'))
        .asked('calculated', 'Halla \(\frac{{fuerza}}{4}\) si P = {fuerza} kN y L = {L} m. Es {={fuerza}*2}.', '<answer fraction="100"><text>pow({fuerza},2)*{L}/4+log(1)</text><tolerance>0.01</tolerance><tolerancetype>1</tolerancetype></answer>'.$unit('kN*m')
            .'<dataset_definitions>'.$set('fuerza', '10', '40', '0', 10, 20, 30, 40).$set('L', '4', '8', '0', 4, 8, 5).'</dataset_definitions>')
        .asked('ddwtos', 'La raíz \(\sqrt[3]{8}\) es [[1]] [exacta].', '<dragbox><text>dos</text></dragbox><dragbox><text>tres</text></dragbox>')
        .asked('multichoice', 'Mira \(\href{javascript:alert(1)}{x}\).', chosen('Sí', 'No'))
        .asked('ddimageortext', 'Ubica las partes.').'</quiz>';
}

it('de Moodle conserva fórmulas, imágenes, tablas, unidades y variables', function (): void {
    $seen = ($this->file)(engineering())->assertOk()->json('data');
    expect(array_column($seen['ready'], 'kind'))->toBe(['single', 'single', 'tf', 'single', 'quantity', 'numeric', 'quantity', 'drag_words'])
        ->and(array_column($seen['errors'], 'message'))->toBe(['La fórmula usa «href», que no se admite.', 'No se trae este tipo: Arrastrar sobre una imagen.'])
        ->and(array_column($seen['ready'], 'kept'))->toBe([['FORMULA'], ['IMAGE'], ['IMAGE'], ['FORMULA', 'TABLE'], ['UNIT'], [], ['FORMULA', 'VARIABLES', 'UNIT'], ['FORMULA']])
        // La misma imagen en dos preguntas es una sola
        ->and($seen['images'])->toBe(1)->and($seen['new_topics'])->toBe(['Resistencia'])
        // Nunca el nombre que le puso Moodle
        ->and($seen['ready'][1]['name'])->toBe('Mira y responde.')
        ->and($seen['ready'][1]['preview']['prompt']['figures'][0]['image']['url'])->toStartWith('data:image/webp;base64,')
        ->and($seen['ready'][1]['preview']['prompt']['figures'][0]['image']['alt'])->toBe('Viga apoyada')
        ->and(json_encode($seen['ready'][1]['preview']))->not->toContain('correct');
    // Mirar no guarda nada
    expect(($this->table)('questions')->count() + ($this->table)('files')->count() + ($this->table)('skills')->count())->toBe(0)->and(Storage::disk('files')->allFiles())->toBe([]);

    // Sin decir de quién son las imágenes, no entra nada
    ($this->file)(engineering(), more: ['save' => '1', 'level' => 3])->assertJsonValidationErrors(['image_author', 'image_license']);
    expect(($this->table)('questions')->count() + ($this->table)('files')->count())->toBe(0)->and(Storage::disk('files')->allFiles())->toBe([]);

    $about = ['save' => '1', 'level' => 3, 'image_author' => 'Rosa Quispe', 'image_license' => 'CC_BY'];
    expect(($this->file)(engineering(), more: $about)->assertOk()->json('data.ready'))->toHaveCount(8);
    expect((array) ($this->table)('file_annotations')->sole(['alt_text', 'author', 'license', 'source']))->toBe(['alt_text' => 'Viga apoyada', 'author' => 'Rosa Quispe', 'license' => 'CC_BY', 'source' => 'Examen_final.xml'])
        ->and(Storage::disk('files')->allFiles())->toHaveCount(1);

    $rows = collect(($this->questions)());
    $first = $rows->first(fn (array $q): bool => str_starts_with($q['stem'], 'Halla \(M'));
    expect($first['stem'])->toBe('Halla \(M=\frac{P*L}{4}\) si \(P<20\) y **L** = 6 × 2.')->and($first['content']['options'][0]['text'])->toBe('\(\sqrt[3]{x}\)')->and($first['explanation'])->toBe('');
    $seeing = $rows->first(fn (array $q): bool => str_contains($q['stem'], '[[figura 1]]'));
    expect($seeing['stem'])->toBe("Mira\n\n[[figura 1]]\n\ny responde.")->and($seeing['figures'][0]['image'])->toMatchArray(['ratio' => 1.5, 'alt' => 'Viga apoyada']);
    expect($rows->first(fn (array $q): bool => str_starts_with($q['stem'], '| P'))['stem'])->toBe("| P | L \\| m |\n|---|---|\n| \\(|x|\\) | 6 |\n\n¿Cuánto es?")
        ->and($rows->firstWhere('stem', 'Pasa 12500 N a kN.')['content'])->toMatchArray(['formula' => '12.5', 'unit' => 'kN', 'tolerance' => 0.8])
        ->and($rows->firstWhere('kind', 'numeric')['stem'])->toBe('¿Cuántas bolsas? (en bolsas)')
        ->and($rows->firstWhere('kind', 'drag_words')['content'])->toBe(['text' => 'La raíz \(\sqrt[3]{8}\) es [dos] (exacta).', 'distractors' => ['tres']]);

    // En la lista, solo las que tienen figura llevan su miniatura
    $listed = collect($this->getJson("/api/v1/banks/{$this->bank}/questions")->assertOk()->json('data'));
    $with = $listed->whereNotNull('figure');
    $thumb = $with->firstOrFail(fn (array $q): bool => str_contains($q['stem'], '[[figura 1]]'));
    expect($with)->toHaveCount(2)->and($listed)->toHaveCount(8);
    $this->get($thumb['figure'])->assertOk()->assertHeader('content-type', 'image/webp');

    // Otra vez el mismo archivo: ni preguntas ni imágenes de más
    ($this->file)(engineering(), more: $about)->assertOk()->assertJsonPath('data.repeated', 8)->assertJsonPath('data.ready', []);
    expect(($this->table)('questions')->count())->toBe(8)->and(($this->table)('files')->count())->toBe(1);
});

it('si algo falla a la mitad, no queda ni una pregunta ni un archivo', function (): void {
    $saved = 0;
    DB::listen(function ($query) use (&$saved): void {
        if (str_starts_with($query->sql, 'insert into "question_versions"') && ++$saved === 3) {
            throw new RuntimeException('Se cayó');
        }
    });
    ($this->file)(engineering(), more: ['save' => '1', 'level' => 3, 'image_author' => 'Rosa', 'image_license' => 'OWN'])->assertServerError();
    expect($saved)->toBe(3)->and(($this->table)('questions')->count() + ($this->table)('files')->count() + ($this->table)('skills')->count())->toBe(0)
        ->and(Storage::disk('files')->allFiles())->toBe([]);
});

it('trae 200 preguntas y 50 imágenes en menos de un minuto', function (): void {
    $file = '<quiz>'.implode('', array_map(fn (int $i): string => asked('multichoice', "¿Cuánto es $i por 3?".($i % 4 === 0 ? '<img src="@@PLUGINFILE@@/a.png">' : ''), chosen((string) ($i * 3), (string) ($i * 5)), $i % 4 === 0 ? '<file name="a.png" encoding="base64">'.drawing($i).'</file>' : ''), range(1, 200))).'</quiz>';
    $from = microtime(true);
    ($this->file)($file, more: ['save' => '1', 'level' => 3, 'image_author' => 'Rosa', 'image_license' => 'OWN'])->assertOk()->assertJsonCount(200, 'data.ready')->assertJsonPath('data.images', 50);
    expect(microtime(true) - $from)->toBeLessThan(60);
});

it('una calculada da a cada alumno sus números, y corrige bien a los dos', function (): void {
    ($this->file)(engineering(), more: ['save' => '1', 'level' => 3, 'image_author' => 'Rosa', 'image_license' => 'OWN'])->assertOk();
    $question = collect(($this->questions)())->first(fn (array $q): bool => str_contains($q['stem'], '\var{'));
    expect($question['content']['variables'])->toEqual([['name' => 'a', 'from' => 10, 'to' => 40, 'step' => 10], ['name' => 'L', 'from' => 4, 'to' => 8, 'step' => 1]])
        ->and($question['content']['formula'])->toBe('((a)^(2))*L/4+ln(1)')->and($question['content']['tolerance'])->toEqual(1);

    $stems = [];
    foreach ([1, 2, 3, 4] as $seed) {
        $ask = fn (?array $response): array => $this->school->call('POST', '/questions/preview', [...$question, 'unexplained' => true, 'seed' => $seed, ...($response === null ? [] : ['response' => $response])])->assertOk()->json('data');
        $stems[] = $stem = $ask(null)['prompt']['stem'];
        expect(preg_match('/^Halla \\\\\(\\\\frac\{\{(\d+)\}\}\{4\}\\\\\) si P = (\d+) kN y L = (\d+) m\. Es (\d+)\.$/', $stem, $m))->toBe(1)->and($m[1])->toBe($m[2])->and((int) $m[4])->toBe(2 * (int) $m[2]);
        $right = $m[2] ** 2 * $m[3] / 4;
        expect($ask(['value' => (string) $right, 'unit' => 'kN*m'])['result']['state'])->toBe('CORRECT')
            ->and($ask(['value' => (string) ($right * 1.2), 'unit' => 'kN*m'])['result']['state'])->not->toBe('CORRECT');
    }
    expect(count(array_unique($stems)))->toBeGreaterThan(1);
});

const EASY = <<<'TXT'
    Tema: Seguridad

    ¿Qué equipo protege la vista?
    -Casco
    • Guantes
    - Lentes *
    - Todas las anteriores
    > Cubren los ojos.

    El casco vence.
    Verdadero

    ¿Cuáles son pares?
    * 2
    - 3
    *4

    ¿Cuántos días tiene una semana?
    = 7 | siete

    ¿Cuánto es 3 + 4?
    = 7

    Une cada país con su capital.
    Perú -> Lima
    Chile -> Santiago

    Explica qué es un riesgo.

    Caso: Una empresa de agua mantiene
    cuatro camiones.

    ¿Qué temperatura es más baja?
    * - 5 grados
    - -5 grados

    Fin del caso

    ¿Cuál es la distancia segura?
    - 1 metro
    - 2 metros

    ¿Quién autoriza?
    * El supervisor
    - El visitante
    que llega primero
    TXT;

it('lee el formato fácil y dice en qué línea falta la correcta', function (): void {
    $data = ($this->paste)(EASY)->assertOk()->json('data');

    expect(array_column($data['ready'], 'kind'))->toBe(['single', 'tf', 'multi', 'short_text', 'numeric', 'match', 'essay', 'single', 'single'])
        ->and(array_column($data['ready'], 'line'))->toBe([3, 10, 13, 18, 21, 24, 28, 33, 43])
        ->and(array_map(fn (array $e): array => [$e['line'], $e['message']], $data['errors']))->toBe([
            [39, 'No marcaste la correcta: pon un asterisco (*) en su línea.'],
            [46, 'Esta línea quedó suelta. Si sigue a la opción de arriba, únelas; si es otra pregunta, deja antes una línea vacía.'],
        ])
        ->and($data['ready'][0]['shown'])->toBe(['stem' => '¿Qué equipo protege la vista?', 'case' => '', 'explanation' => 'Cubren los ojos.', 'lines' => [
            ['text' => 'Casco', 'right' => false], ['text' => 'Guantes', 'right' => false], ['text' => 'Lentes', 'right' => true], ['text' => 'Todas las anteriores', 'right' => false],
        ]])
        ->and($data['ready'][0]['traits'])->toContain('LAST')
        ->and($data['ready'][7]['shown']['case'])->toBe("Una empresa de agua mantiene\ncuatro camiones.")
        // Solo se quita el primer signo
        ->and(array_column($data['ready'][7]['shown']['lines'], 'text'))->toBe(['- 5 grados', '-5 grados'])
        ->and($data['ready'][8]['shown']['case'])->toBe('')->and($data['ready'][8]['topic'])->toBe('Seguridad');

    ($this->paste)(EASY, ['save' => true, 'level' => 1])->assertOk();
    $question = collect(($this->questions)())->first(fn (array $q): bool => $q['case'] !== '');
    // Se puede corregir sin inventar una explicación, y el caso no se pierde
    $this->school->call('PUT', "/questions/{$question['id']}", [...$question, 'stem' => '¿Cuál es más baja?'])->assertOk()
        ->assertJsonPath('data.case', $question['case'])->assertJsonPath('data.explanation', '');
    $this->school->call('POST', '/questions/preview', [...$question, 'unexplained' => true, 'seed' => 3])->assertOk()->assertJsonPath('data.prompt.case', $question['case']);
    // Una nueva sí la pide
    $this->school->call('POST', "/banks/{$this->bank}/questions", $question)->assertJsonValidationErrors(['explanation']);
});

it('lee Aiken como lo escribe un docente en Word', function (): void {
    $text = "\xEF\xBB\xBF".str_replace("\n", "\r\n", <<<'TXT'
        Cuál no es una política pública?
        A. Una ley.
        B)Un “tratado”
        C. A. Smith la escribió
        D. d)Todas las anteriores
        E.
        ANSWER: D
        1)el enfoque avanza 2)por pasos.
        A) Verdadero
        B) Falso

        ANSWER: a
        ¿Cuál es correcta?
        A. Una
        B. Otra
        C. A y B son correctas
        RESPUESTA: C
        ¿Y esta?
        A. Una
        B. Otra
        ANSWER: E
        TXT);
    $found = QuestionText::read($text);

    expect(array_map(fn ($f): ?string => $f->data['kind'] ?? null, $found))->toBe(['single', 'tf', 'single', null])
        ->and($found[0]->data['content']['options'])->toBe([
            ['text' => 'Una ley.', 'correct' => false, 'feedback' => ''], ['text' => 'Un “tratado”', 'correct' => false, 'feedback' => ''], ['text' => 'A. Smith la escribió', 'correct' => false, 'feedback' => ''],
            ['text' => 'Todas las anteriores', 'correct' => true, 'feedback' => '', 'last' => true],
        ])
        ->and(array_slice($found[0]->notes, 0, 2))->toBe(['La opción D traía su letra dos veces. Se quitó una.', 'La opción E estaba vacía. Se quitó.'])
        ->and($found[1]->data['content']['statements'][0])->toMatchArray(['text' => '1)el enfoque avanza 2)por pasos.', 'value' => true])
        ->and($found[2]->data['content']['fixed'])->toBeTrue()
        // Nunca se elige otra
        ->and([$found[3]->line, $found[3]->error])->toBe([21, '«E» no es la letra de una opción con texto. Revisa cuál es la correcta.'])
        ->and(Traits::of($found[0]->data))->toBe(['LAST', 'NEGATIVE', 'NO_OPENING']);

    // Un .txt de Windows, sin marca inicial
    expect(QuestionText::read((string) mb_convert_encoding("¿Año?\nA. Sí\nB. No\nANSWER: A", 'Windows-1252', 'UTF-8'))[0]->name)->toBe('¿Año?');
});

it('lee GIFT, y el formato se reconoce solo', function (): void {
    $found = QuestionText::read(<<<'TXT'
        // Un comentario
        $CATEGORY: $course$/top/Historia/Perú

        ::P1:: ¿Capital del Perú? {
        =Lima#Bien
        ~Cusco#Fue la capital inca.

        ~Ninguna
        ####Lima, desde 1535.}

        ¿Cuáles son pares? {~%50%2 ~%50%4 ~%-100%5}

        La Tierra es plana.{F#Es casi una esfera.}

        El {=Perú =Peru} limita con Chile.

        ¿Cuánto es \(\frac\{1\}\{2\}\) de 6? {#3:0.1}

        Entre 1 y 5 {#1..5}

        Une. {=Perú -> Lima =Chile -> Santiago}

        ¿Qué es 2 \= 2\: a\~b? {}

        Falta la respuesta.

        ¿Y esta? {~Una ~Otra}
        TXT);

    expect(array_map(fn ($f): ?string => $f->data['kind'] ?? null, $found))->toBe(['single', 'multi', 'tf', 'short_text', 'numeric', 'numeric', 'match', 'essay', null, null])
        ->and([$found[0]->unit, $found[0]->topic, $found[0]->line])->toBe(['Historia', 'Perú', 4])
        ->and($found[0]->data)->toMatchArray(['stem' => '¿Capital del Perú?', 'explanation' => 'Lima, desde 1535.'])
        ->and($found[0]->data['content']['options'][1])->toBe(['text' => 'Cusco', 'correct' => false, 'feedback' => 'Fue la capital inca.'])
        ->and($found[2]->data['content']['statements'][0])->toBe(['text' => 'La Tierra es plana.', 'value' => false, 'feedback' => 'Es casi una esfera.'])
        ->and($found[3]->data['stem'])->toBe('El _____ limita con Chile.')
        ->and($found[4]->data['stem'])->toBe('¿Cuánto es \(\frac{1}{2}\) de 6?')->and($found[4]->data['content'])->toBe(['value' => '3', 'tolerance' => '0.1'])
        ->and($found[5]->data['content'])->toBe(['value' => '3', 'tolerance' => '2'])
        ->and($found[7]->data['stem'])->toBe('¿Qué es 2 = 2: a~b?')
        ->and($found[9]->error)->toContain('No dice cuál es la correcta');
});

it('«Todas las anteriores» queda siempre al final, y lo que nombra letras no se mezcla', function (): void {
    $kind = KindCatalog::get('single');
    $shuffled = function (string ...$texts) use ($kind): array {
        $content = OptionOrder::content(array_map(fn (string $t, int $i): array => ['text' => $t, 'correct' => $i === 0, 'feedback' => ''], $texts, array_keys($texts)));
        $built = $kind->build($content, new Ids(5));
        expect($kind->form($built->prompt, $built->secret, $built->feedback))->toBe($content);

        return array_map(fn (int $seed): array => array_column($kind->present($built->prompt, $built->secret, new Randomizer(new Mt19937($seed)))['options'], 'text'), range(1, 100));
    };

    $orders = $shuffled('Uno', 'Dos', 'Tres', 'Todas las anteriores');
    expect(array_unique(array_column($orders, 3)))->toBe(['Todas las anteriores'])->and(count(array_unique(array_column($orders, 0))))->toBe(3)
        ->and(array_unique($shuffled('Uno', 'Dos', 'Solo A y B'), SORT_REGULAR))->toBe([['Uno', 'Dos', 'Solo A y B']]);
    foreach (['Ninguno', 'todos', 'A, B y C', 'Las opciones A y C', 'Tanto A como B', 'Todavía no' => false, 'A y Bolivia' => false] as $text => $last) {
        expect(OptionOrder::goesLast(is_int($text) ? $last : $text))->toBe($last !== false);
    }

    // El informe para las que ya existían
    ($this->paste)("¿Cuál?\n* Una\n- Todas las anteriores", ['save' => true, 'level' => 1])->assertOk();
    $this->artisan('preguntas:al-final')->doesntExpectOutputToContain('Todas las anteriores')->assertSuccessful();
    School::db()->table('question_versions')->where('tenant_id', $this->school->tenant)->update(['prompt_json' => School::db()->raw("replace(prompt_json::text, '\"last\": true', '\"last\": false')::jsonb")]);
    $this->artisan('preguntas:al-final')->expectsOutputToContain('«Todas las anteriores»')->assertSuccessful();
});

it('con las repetidas: omite, reemplaza o conserva, como diga el docente', function (): void {
    $text = "Cuál es la capital?\n* Lima\n- Cusco";
    ($this->paste)($text, ['save' => true, 'level' => 1])->assertOk();
    // La misma, escrita con otros signos
    $again = "¿CUAL es la capital?\n* Lima.\n- Cusco\n> Desde 1535.";
    expect(($this->paste)($again)->json('data.repeats.0.name'))->toBe('¿CUAL es la capital?');

    $replaced = ($this->paste)($again, ['save' => true, 'level' => 1, 'repeated' => 'replace'])->assertOk()->json('data');
    expect([$replaced['replaced'], $replaced['repeated']])->toBe([1, 0])->and(($this->questions)())->toHaveCount(1)->and(($this->questions)()[0]['explanation'])->toBe('Desde 1535.');

    ($this->paste)($again, ['save' => true, 'level' => 1, 'repeated' => 'keep'])->assertOk();
    expect(($this->questions)())->toHaveCount(2);
    // 3.5 y 35 no son lo mismo
    expect(($this->paste)("¿Cuánto?\n= 3.5\n\n¿Cuánto?\n= 35")->json('data.ready'))->toHaveCount(2);

    $this->school->person('TEACHER', 'otra@ejemplo.test');
    $this->school->call('DELETE', '/session');
    $this->school->signIn('otra@ejemplo.test')->assertOk();
    expect(($this->paste)($again, ['save' => true, 'level' => 1, 'repeated' => 'replace'])->json('data.errors.0.message'))->toContain('la escribió otra persona');
});

it('el docente elige el tema, pega el caso que faltaba y acepta los «¿» uno por uno', function (): void {
    $topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Gestión', 'title' => 'Contratos'])->assertCreated()->json('data');
    $topic = collect($topic['topics'] ?? $this->school->call('GET', '/bank')->json('data.topics'))->firstWhere('title', 'Contratos')['id'];
    $text = "Convocado el proceso. Qué corresponde en este caso?\n* Suspender\n- Seguir\n\nCuál sirve?\n* Uno\n- Otro";
    expect(($this->paste)($text)->json('data.ready.0.traits'))->toContain('NO_CASE')->toContain('NO_OPENING');

    ($this->paste)($text, ['save' => true, 'level' => 2, 'topic' => $topic, 'case' => 'Una empresa contrata.', 'case_for' => [1], 'openings' => [1]])->assertOk()->assertJsonPath('data.ready.0.topic', 'Contratos')->assertJsonPath('data.new_topics', []);
    $rows = collect(($this->questions)())->keyBy('stem');
    expect($rows->keys()->sort()->values()->all())->toBe(['Convocado el proceso. ¿Qué corresponde en este caso?', 'Cuál sirve?'])
        ->and($rows['Convocado el proceso. ¿Qué corresponde en este caso?'])->toMatchArray(['case' => 'Una empresa contrata.', 'topic_id' => $topic])->and($rows['Cuál sirve?']['case'])->toBe('');
    // Sin nivel también se guarda
    ($this->paste)("¿Otra?\n* Sí\n- No", ['save' => true])->assertOk();
    expect(collect(($this->questions)())->firstWhere('stem', '¿Otra?')['level'])->toBeNull();
});

it('se lleva las preguntas a Moodle y a Aiken, y dice las que no caben', function (): void {
    ($this->file)(engineering(), more: ['save' => '1', 'level' => 3, 'image_author' => 'Rosa', 'image_license' => 'OWN'])->assertOk();
    ($this->paste)(EASY, ['save' => true, 'level' => 1])->assertOk();

    $xml = $this->school->call('GET', "/banks/{$this->bank}/export?format=xml")->assertOk()->json('data');
    expect([$xml['count'], $xml['left_out']])->toBe([15, ['quantity' => 1, 'drag_words' => 1]]);
    // De ida y vuelta son las mismas, menos las dos con imagen, que ya no es el mismo archivo, y la que lleva el caso en su enunciado
    $back = ($this->file)($xml['text'])->assertOk()->json('data');
    expect($back['errors'])->toBe([])->and($back['repeated'])->toBe(12)->and($back['images'])->toBe(1);

    $aiken = $this->school->call('GET', "/banks/{$this->bank}/export?format=aiken")->assertOk()->json('data');
    expect($aiken['text'])->toContain("El casco vence.\nA. Verdadero\nB. Falso\nANSWER: A\n")->and($aiken['left_out'])->toHaveKeys(['multi', 'quantity', 'match'])
        ->and(array_filter(QuestionText::read($aiken['text']), fn ($f): bool => $f->error !== ''))->toBe([]);
    $this->school->call('GET', "/banks/{$this->bank}/export?format=pdf")->assertJsonValidationErrors(['format']);
});

it('un margen en porcentaje llega a Moodle como cantidad, y un conjunto de valores va y vuelve por Excel', function (): void {
    $topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'U', 'title' => 'T'])->json('topic_id');
    $add = fn (string $kind, string $stem, array $content) => $this->school->call('POST', "/banks/{$this->bank}/questions", [...question($topic, $kind), 'stem' => $stem, 'content' => $content])->assertCreated();
    $add('numeric', '¿Cuánto mide?', ['value' => '200', 'tolerance' => '1', 'tolerance_type' => 'percent']);
    $add('numeric', '¿Cuánto pesa?', ['value' => '200', 'tolerance' => '1']);
    $add('value_set', '¿Cuáles son las raíces?', ['variables' => [], 'rules' => '', 'items' => ['2', '-3'], 'repeats' => false]);
    $text = $this->school->call('GET', "/banks/{$this->bank}/export?format=xml")->assertOk()->json('data.text');
    expect($text)->toContain('<text>200</text><tolerance>2</tolerance>')->toContain('<text>200</text><tolerance>1</tolerance>');
    // En el Excel tampoco se queda fuera: sin repetidos, esa casilla da igual
    expect($this->school->call('GET', "/banks/{$this->bank}/export?format=xlsx")->assertOk()->json('data.left_out'))->not->toHaveKey('value_set');
});

it('no guarda una lista de alumnos con notas', function (): void {
    expect(($this->file)("Apellidos y nombres;Nota\nAna Ruiz;15", 'notas.csv')->json('errors.file.0'))->toContain('lista de alumnos o de notas');
});

/** Son de un docente: no van en el repositorio. Quien los tenga pone su carpeta en NEXO_CASOS. */
it('lee los exámenes reales como dice su resultado esperado', function (): void {
    $folder = (string) getenv('NEXO_CASOS');
    $expected = fn (string $name): array => json_decode((string) file_get_contents("$folder/$name"), true, flags: JSON_THROW_ON_ERROR);
    foreach (['Modelo_examen_lote0001.txt' => 'resultado_esperado.json', 'Modelo_examen_lote.docx' => 'resultado_esperado.json', 'Banco_moodle.xml' => 'Banco_moodle_esperado.json'] as $file => $result) {
        $found = ImportQuestions::open("$folder/$file", pathinfo($file, PATHINFO_EXTENSION));
        foreach ($expected($result)['preguntas'] as $i => $want) {
            $data = $found[$i]->data;
            $options = $data['content']['options'] ?? array_map(fn (string $t): array => ['text' => $t, 'correct' => ($t === 'Verdadero') === $data['content']['statements'][0]['value']], ['Verdadero', 'Falso']);
            expect([$data['kind'], $found[$i]->name, array_column($options, 'text'), array_find($options, fn (array $o): bool => $o['correct'])['text']])
                ->toBe([$want['tipo'], $want['enunciado'], $want['opciones'], $want['correcta']]);
        }
    }
})->skip(fn (): bool => ! is_file(getenv('NEXO_CASOS').'/Banco_moodle.xml'), 'Sin los exámenes reales');
