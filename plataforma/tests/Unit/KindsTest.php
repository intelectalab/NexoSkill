<?php

declare(strict_types=1);

use App\Modules\Questions\Application\MathService;
use App\Modules\Questions\Domain\Calculated;
use App\Modules\Questions\Domain\CrosswordLayout;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\NumberText;
use App\Modules\Questions\Domain\PlainText;
use App\Modules\Questions\Domain\Variants;
use Illuminate\Validation\ValidationException;
use Random\Engine\Mt19937;
use Random\Randomizer;
use Tests\Support\School;

function built(string $kind, ?array $content = null): object
{
    $type = KindCatalog::get($kind);
    $built = $type->build($content ?? sampleContent($kind), new Ids(7));
    $secret = $built->secret;
    if ($type instanceof Calculated) {
        $secret = $type->prepared($secret, array_map(fn (array $job): mixed => app(MathService::class)->run(...$job), $type->toPrepare($secret)));
    }

    // Como queda después de pasar por la base
    return (object) json_decode(json_encode(['prompt' => $built->prompt, 'secret' => $secret, 'feedback' => $built->feedback], JSON_THROW_ON_ERROR), true);
}

/** La pregunta con los números que le tocan a una semilla. */
function dealt(string $kind, ?array $content = null, int $seed = 1): object
{
    $q = built($kind, $content);

    return (object) Variants::pick(['kind' => $kind, 'prompt' => $q->prompt, 'secret' => $q->secret, 'feedback' => $q->feedback, 'hint' => '', 'explanation' => ''], $seed);
}

/** Lee la respuesta y, si hace falta, la lleva al servicio de matemática. */
function readFully(string $kind, object $q, array $raw): array
{
    $type = KindCatalog::get($kind);
    $response = $type->read($q->prompt, $raw);

    return $type instanceof Calculated
        ? $type->checked($response, array_map(fn (array $job): mixed => app(MathService::class)->run(...$job), $type->toCheck($q->prompt, $q->secret, $response))) : $response;
}

/** Elementos entre los mismos dos puntos: [tipo, nombre, valor]. */
function circuit(array $elements, string $asked = 'A'): array
{
    return ['elements' => array_map(fn (array $e): array => ['type' => $e[0], 'name' => $e[1], 'from' => [0, 0], 'to' => [0, 1], 'value' => $e[2], 'unit' => $e[0] === 'V' ? 'V' : 'Ω'], $elements),
        'parts' => [['ask' => 'i', 'text' => 'Corriente', 'element' => $asked, 'points' => 1]]];
}

/** Responde con textos, para que la prueba se lea. */
function respond(string $kind, array $prompt, mixed $answer): array
{
    $slots = array_column(array_filter($prompt['segments'] ?? [], is_array(...)), 'slot');

    return match ($kind) {
        'single' => ['selected' => idOf($prompt['options'], $answer)],
        'multi' => ['selected' => array_map(fn (string $t): string => idOf($prompt['options'], $t), $answer)],
        'tf' => ['values' => array_combine(array_column($prompt['statements'], 'id'), $answer)],
        'match' => ['pairs' => collect($answer)->mapWithKeys(fn (string $r, string $l): array => [idOf($prompt['left'], $l) => idOf($prompt['right'], $r)])->all()],
        'order' => ['sequence' => array_map(fn (string $t): string => idOf($prompt['items'], $t), $answer)],
        'drag_words' => ['slots' => collect($answer)->mapWithKeys(fn (string $t, int $i): array => [$slots[$i] => idOf($prompt['bank'], $t)])->all()],
        'numeric' => ['value' => $answer],
        'short_text', 'essay', 'dictation' => ['text' => $answer],
        'audio_single' => ['selected' => idOf($prompt['options'], $answer)],
        'reading', 'audio_dialog' => ['answers' => collect($answer)->mapWithKeys(fn (string $t, int $i): array => [$prompt['questions'][$i]['id'] => idOf($prompt['questions'][$i]['options'], $t)])->all()],
        'speak' => ['recording' => School::$audio],
        'drag_classify' => ['groups' => collect($answer)->mapWithKeys(fn (string $g, string $t): array => [idOf($prompt['items'], $t) => idOf($prompt['groups'], $g)])->all()],
        'mark_words' => ['marked' => array_map(fn (string $t): string => idOf(array_filter($prompt['tokens'], is_array(...)), $t), $answer)],
        'crossword' => ['cells' => array_merge(...array_map(function (string $word, string $clue) use ($prompt): array {
            $entry = collect($prompt['entries'])->firstWhere('text', $clue);

            return array_combine(CrosswordLayout::cells($entry, $entry['length']), mb_str_split($word));
        }, $answer, array_keys($answer)))],
        'wordsearch' => ['found' => $answer],
        'hotspot' => ['points' => collect($answer)->mapWithKeys(fn (array $p, string $t): array => [idOf($prompt['parts'], $t) => $p])->all()],
        'find_image' => ['points' => $answer],
        'compare_slider' => ['selected' => idOf($prompt['options'], $answer)],
        'board' => ['places' => collect($answer)->mapWithKeys(fn (string $to, string $what): array => [thingOf($prompt, $what) => thingOf($prompt, $to)])->all()],
        'timeline' => ['years' => collect($answer)->mapWithKeys(fn (int $y, string $t): array => [idOf($prompt['events'], $t) => $y])->all()],
        'build_chart' => ['values' => collect($answer)->mapWithKeys(fn (int $v, string $t): array => [idOf($prompt['bars'], $t) => $v])->all()],
        'slider_lab' => ['distance' => $answer],
        'symbolic' => ['text' => $answer],
        'stepwise' => ['lines' => $answer],
        'balance' => ['value' => $answer],
        'paint_parts' => ['painted' => $answer],
        'curve_drag' => array_combine(['h', 'v', 'c'], $answer),
        'quantity' => array_combine(['value', 'unit'], $answer),
        'multi_stage' => ['stages' => collect($answer)->mapWithKeys(fn (array $a, int $i): array => [$prompt['stages'][$i]['id'] => ['value' => $a[0], 'unit' => $a[1] ?? '']])->all()],
        'match_chart' => ['pairs' => collect($answer)->mapWithKeys(fn (string $l, int $i): array => [idOf($prompt['left'], $l) => chartOf($prompt, $i)])->all()],
        'worked_solution' => ['lines' => ['Integro', 'Listo'], 'final' => $answer],
        'multi_part' => ['parts' => collect($answer)->mapWithKeys(fn (array $a, int $i): array => [$prompt['parts'][$i]['id'] => ['value' => $a[0], 'unit' => $a[1] ?? '']])->all()],
    };
}

/** Algo de una lámina, por su dibujo o su texto. La foto es la única sin nombre. */
function thingOf(array $prompt, string $name): string
{
    return collect($prompt['elements'])->first(fn (array $e): bool => ($e['drawing'] ?? $e['text'] ?? 'foto') === $name)['id'];
}

/** Una lámina para tocar: cada cosa, con lo que hace. */
function touchBoard(array $roles): array
{
    return ['background' => 'white', 'elements' => array_map(fn (array $r, int $i): array => ['key' => "k$i", 'type' => 'drawing', 'drawing' => $r[0], 'x' => 10 * $i, 'y' => 50, 'size' => 15, 'role' => $r[1], 'to' => $r[2] ?? null], $roles, array_keys($roles))];
}

/** El gráfico por su forma: 0 sube, 1 baja, 2 es una parábola. */
function chartOf(array $prompt, int $shape): string
{
    return collect($prompt['charts'])->first(fn (array $c): bool => match ($shape) {
        0 => $c['heights'][0] < 0, 1 => $c['heights'][120] < 0, default => $c['heights'][0] > 0 && $c['heights'][120] > 0
    })['id'];
}

it('corrige cada tipo: correcto, parcial e incorrecto', function (string $kind, mixed $answer, ?float $expected): void {
    $q = dealt($kind);
    $type = KindCatalog::get($kind);
    $response = readFully($kind, $q, respond($kind, $q->prompt, $answer));
    $fraction = $type->grade($q->prompt, $q->secret, $response);

    expect($fraction === null ? null : round($fraction, 4))->toBe($expected);
})->with([
    'única, correcta' => ['single', 'Lima', 1.0],
    'única, incorrecta' => ['single', 'Cusco', 0.0],
    'varias, correcta' => ['multi', ['3', '2'], 1.0],
    'varias, falta una' => ['multi', ['2'], 0.5],
    'varias, un acierto y un error' => ['multi', ['2', '4'], 0.0],
    'varias, dos aciertos y un error' => ['multi', ['2', '3', '4'], 0.5],
    'varias, marcar todo no da puntos' => ['multi', ['2', '3', '4', '9'], 0.0],
    'verdadero o falso, correcta' => ['tf', [true, false], 1.0],
    'verdadero o falso, parcial' => ['tf', [true, true], 0.5],
    'verdadero o falso, incorrecta' => ['tf', [false, true], 0.0],
    'relacionar, correcta' => ['match', ['Perú' => 'Lima', 'Chile' => 'Santiago'], 1.0],
    'relacionar, parcial' => ['match', ['Perú' => 'Lima', 'Chile' => 'Quito'], 0.5],
    'relacionar, incorrecta' => ['match', ['Perú' => 'Santiago', 'Chile' => 'Lima'], 0.0],
    'ordenar, correcta' => ['order', ['Uno', 'Dos', 'Tres', 'Cuatro'], 1.0],
    'ordenar, parcial' => ['order', ['Dos', 'Tres', 'Cuatro', 'Uno'], 0.6667],
    'ordenar, incorrecta' => ['order', ['Cuatro', 'Tres', 'Dos', 'Uno'], 0.0],
    'completar, correcta' => ['drag_words', ['cuatro', 'aurículas'], 1.0],
    'completar, parcial' => ['drag_words', ['tres', 'aurículas'], 0.5],
    'completar, incorrecta' => ['drag_words', ['aurículas', 'cuatro'], 0.0],
    'numérica, con coma' => ['numeric', '3,5', 1.0],
    'numérica, como fracción' => ['numeric', '7/2', 1.0],
    'numérica, en el borde del margen' => ['numeric', '3.6', 1.0],
    'numérica, fuera del margen' => ['numeric', '3.61', 0.0],
    'corta, sin tilde ni mayúsculas' => ['short_text', '  LA   Fotosintesis ', 1.0],
    'corta, incorrecta' => ['short_text', 'respiración', 0.0],
    'abierta, la califica el docente' => ['essay', 'Tres palabras bastan', null],
    'lectura, correcta' => ['reading', ['Ica', 'No'], 1.0],
    'lectura, parcial' => ['reading', ['Ica', 'Sí'], 0.5],
    'lectura, falta una' => ['reading', ['Ica'], 0.5],
    'lectura, incorrecta' => ['reading', ['Tacna', 'Sí'], 0.0],
    'conversación, parcial' => ['audio_dialog', ['Piura', 'No'], 0.5],
    'escuchar, correcta' => ['audio_single', 'Ica', 1.0],
    'escuchar, incorrecta' => ['audio_single', 'Piura', 0.0],
    'dictado, sin signos ni mayúsculas' => ['dictation', 'mamá el reservado año llegó', 1.0],
    'dictado, una tilde menos' => ['dictation', 'Mama, el reservado año llegó.', 0.8],
    'dictado, se salta una y sigue bien' => ['dictation', 'mamá reservado año llegó', 0.8],
    'dictado, palabras de más' => ['dictation', 'mamá el reservado año llegó uno dos tres cuatro cinco', 0.5],
    'dictado, incorrecto' => ['dictation', 'otra cosa', 0.0],
    'hablar, lo califica el docente' => ['speak', null, null],
    'clasificar, correcta' => ['drag_classify', ['Mango' => 'Frutas', 'Uva' => 'Frutas', 'Apio' => 'Verduras', 'Nabo' => 'Verduras'], 1.0],
    'clasificar, parcial' => ['drag_classify', ['Mango' => 'Frutas', 'Uva' => 'Verduras', 'Apio' => 'Verduras'], 0.5],
    'clasificar, incorrecta' => ['drag_classify', ['Mango' => 'Verduras'], 0.0],
    'marcar, correcta' => ['mark_words', ['duerme', 'gato'], 1.0],
    'marcar, falta una' => ['mark_words', ['gato'], 0.5],
    'marcar, un acierto y un error' => ['mark_words', ['gato', 'negro'], 0.0],
    'marcar todo no da puntos' => ['mark_words', ['El', 'gato', 'negro', 'duerme', 'en', 'la', 'silla'], 0.0],
    'crucigrama, sin tilde y en minúsculas' => ['crossword', ['Bombea la sangre' => 'corazon', 'Filtra la sangre' => 'riñon', 'Cubre el cuerpo' => 'piel'], 1.0],
    'crucigrama, una palabra' => ['crossword', ['Bombea la sangre' => 'CORAZON'], 0.3333],
    'tocar, correcta' => ['hotspot', ['Aurícula' => [30, 20], 'Ventrículo' => [61.5, 71]], 1.0],
    // La imagen es 1.5 veces más ancha que alta: 9 partes del alto son 6 del ancho
    'tocar, en el borde del círculo' => ['hotspot', ['Aurícula' => [30, 29], 'Ventrículo' => [60, 55]], 1.0],
    'tocar, parcial' => ['hotspot', ['Aurícula' => [30, 29.5], 'Ventrículo' => [60, 70]], 0.5],
    'tocar, nombres cambiados' => ['hotspot', ['Aurícula' => [60, 70], 'Ventrículo' => [30, 20]], 0.0],
    'encontrar, en cualquier orden' => ['find_image', [[60, 70], [30, 20]], 1.0],
    'encontrar, dos marcas en la misma cosa' => ['find_image', [[60, 70], [61, 70]], 0.5],
    'encontrar, incorrecta' => ['find_image', [[1, 99]], 0.0],
    'antes y después, correcta' => ['compare_slider', 'Hay menos hielo', 1.0],
    'antes y después, incorrecta' => ['compare_slider', 'Nada', 0.0],
    'lámina, correcta' => ['board', ['fish' => 'pond', 'Mapa' => 'foto'], 1.0],
    'lámina, parcial' => ['board', ['fish' => 'pond', 'Mapa' => 'pond'], 0.5],
    'lámina, lo que sobra descuenta' => ['board', ['fish' => 'pond', 'Mapa' => 'foto', 'ball' => 'foto'], 0.5],
    'lámina, incorrecta' => ['board', ['fish' => 'foto', 'Mapa' => 'pond'], 0.0],
    'línea, dentro del margen' => ['timeline', ['Independencia' => 1822, 'Batalla de Ayacucho' => 1824], 1.0],
    'línea, parcial' => ['timeline', ['Independencia' => 1823, 'Batalla de Ayacucho' => 1824], 0.5],
    'línea, incorrecta' => ['timeline', ['Independencia' => 1840], 0.0],
    'gráfico, correcta' => ['build_chart', ['Enero' => 20, 'Febrero' => 35], 1.0],
    'gráfico, parcial' => ['build_chart', ['Enero' => 25, 'Febrero' => 35], 0.5],
    'gráfico, incorrecta' => ['build_chart', ['Enero' => 0, 'Febrero' => 0], 0.0],
    'escalera, en el borde del margen' => ['slider_lab', 1.7, 1.0],
    'escalera, un poco lejos' => ['slider_lab', 1.9, 0.5],
    'escalera, de pie contra la pared' => ['slider_lab', 0.2, 0.0],
    'fórmula, escrita de otra forma' => ['symbolic', 'x(x+3)', 1.0],
    'fórmula, incorrecta' => ['symbolic', 'x^2 + 3', 0.0],
    'paso a paso, correcta' => ['stepwise', ['3x = 15', 'x = 5'], 1.0],
    'paso a paso, un error en medio' => ['stepwise', ['3x = 23', 'x = 5'], 0.0],
    'balanza, correcta' => ['balance', 4, 1.0],
    'balanza, incorrecta' => ['balance', 5, 0.0],
    'pintar, cualquiera de ellas' => ['paint_parts', [7, 0, 2, 3, 5, 6], 1.0],
    'pintar, falta una' => ['paint_parts', [0, 1, 2, 3, 4], 0.0],
    'curva, correcta' => ['curve_drag', [2, -1, 1], 1.0],
    'curva, sin mover no da puntos' => ['curve_drag', [0, 0, 1], 0.0],
    'curva, parcial' => ['curve_drag', [2, 0, 1], 0.5],
    'curva, movió lo que ya estaba bien' => ['curve_drag', [2, -1, 2], 0.6667],
    'unidad, correcta' => ['quantity', ['72', 'km/h'], 1.0],
    'unidad, otra que mide lo mismo' => ['quantity', ['20', 'm/s'], 1.0],
    'unidad, número bien y unidad mal' => ['quantity', ['72', 'm/s'], 0.0],
    'unidad, no mide eso' => ['quantity', ['72', 'kg'], 0.0],
    'etapas, correcta' => ['multi_stage', [['12', 'm^2'], ['60']], 1.0],
    'etapas, arrastra un error y sigue bien' => ['multi_stage', [['10', 'm^2'], ['50']], 0.25],
    'etapas, una vacía' => ['multi_stage', [['12', 'm^2']], 0.5],
    'etapas, incorrecta' => ['multi_stage', [['10', 'm'], ['1']], 0.0],
    'gráficos, correcta' => ['match_chart', ['Sube', 'Baja', 'Es una parábola'], 1.0],
    'gráficos, parcial' => ['match_chart', ['Baja', 'Sube', 'Es una parábola'], 0.3333],
    'gráficos, incorrecta' => ['match_chart', ['Baja', 'Es una parábola', 'Sube'], 0.0],
    'desarrollo, lo califica el docente' => ['worked_solution', '0.5x^2', null],
    'circuito, correcta' => ['multi_part', [['8'], ['1.3333', 'kΩ'], ['16']], 1.0],
    'circuito, arrastra un error y sigue bien' => ['multi_part', [['6'], ['1333', 'ohm'], ['12']], 0.375],
    'circuito, un inciso vacío no anula los demás' => ['multi_part', [['8']], 0.5],
    'circuito, incorrecta' => ['multi_part', [['1'], ['4', 'kΩ'], ['1']], 0.0],
    'crucigrama, la ene no es eñe' => ['crossword', ['Filtra la sangre' => 'RINON'], 0.0],
]);

it('una respuesta vacía no es una respuesta', function (string $kind): void {
    foreach ([[], ['selected' => null, 'values' => [], 'pairs' => [], 'sequence' => [], 'slots' => [], 'value' => ' ', 'text' => '  ',
        'answers' => [], 'recording' => null, 'groups' => [], 'marked' => [], 'cells' => [], 'found' => [], 'points' => [], 'years' => [], 'distance' => null,
        'lines' => ['', ' '], 'painted' => [], 'h' => null, 'unit' => 'm', 'stages' => [], 'final' => '', 'parts' => []]] as $empty) {
        $type = KindCatalog::get($kind);
        expect($type->read(built($kind)->prompt, $empty))->toBeNull();
    }
})->with(KindCatalog::codes());

it('rechaza una respuesta manipulada', function (string $kind, Closure $response): void {
    $q = built($kind);
    expect(fn () => KindCatalog::get($kind)->read($q->prompt, $response($q->prompt)))->toThrow(InvalidResponse::class);
})->with([
    'opción inventada' => ['single', fn () => ['selected' => 'correct']],
    'lista donde va una' => ['single', fn (array $p) => ['selected' => array_column($p['options'], 'id')]],
    'opción inventada entre varias' => ['multi', fn (array $p) => ['selected' => [$p['options'][0]['id'], 'x']]],
    'lista dentro de la lista' => ['multi', fn () => ['selected' => [['a']]]],
    'texto donde va sí o no' => ['tf', fn (array $p) => ['values' => [$p['statements'][0]['id'] => 'true']]],
    'afirmación inventada' => ['tf', fn () => ['values' => ['x' => true]]],
    'la misma ficha en dos lugares' => ['match', fn (array $p) => ['pairs' => array_fill_keys(array_column($p['left'], 'id'), $p['right'][0]['id'])]],
    'pareja inventada' => ['match', fn (array $p) => ['pairs' => [$p['left'][0]['id'] => 'x']]],
    'falta un elemento' => ['order', fn (array $p) => ['sequence' => array_slice(array_column($p['items'], 'id'), 1)]],
    'un elemento repetido' => ['order', fn (array $p) => ['sequence' => array_fill(0, 4, $p['items'][0]['id'])]],
    'espacio inventado' => ['drag_words', fn (array $p) => ['slots' => ['x' => $p['bank'][0]['id']]]],
    'no es un número' => ['numeric', fn () => ['value' => 'tres y medio']],
    'división entre cero' => ['numeric', fn () => ['value' => '1/0']],
    'fórmula' => ['numeric', fn () => ['value' => 'system("ls")']],
    'texto larguísimo' => ['short_text', fn () => ['text' => str_repeat('a', 101)]],
    'abierta muy corta' => ['essay', fn () => ['text' => 'Dos palabras']],
    'abierta muy larga' => ['essay', fn () => ['text' => 'uno dos tres cuatro cinco seis siete']],
    'opción de otra pregunta' => ['reading', fn (array $p) => ['answers' => [$p['questions'][0]['id'] => $p['questions'][1]['options'][0]['id']]]],
    'pregunta inventada' => ['audio_dialog', fn (array $p) => ['answers' => ['x' => $p['questions'][0]['options'][0]['id']]]],
    'opción inventada al escuchar' => ['audio_single', fn () => ['selected' => 'x']],
    'dictado larguísimo' => ['dictation', fn () => ['text' => str_repeat('a ', 2500)]],
    'grabación que no es un archivo' => ['speak', fn () => ['recording' => '../../etc/passwd']],
    'grupo inventado' => ['drag_classify', fn (array $p) => ['groups' => [$p['items'][0]['id'] => 'x']]],
    'elemento inventado' => ['drag_classify', fn (array $p) => ['groups' => ['x' => $p['groups'][0]['id']]]],
    'palabra inventada' => ['mark_words', fn () => ['marked' => ['x']]],
    'casilla fuera del crucigrama' => ['crossword', fn () => ['cells' => ['99,99' => 'A']]],
    'dos letras en una casilla' => ['crossword', fn (array $p) => ['cells' => [$p['entries'][0]['row'].','.$p['entries'][0]['col'] => 'AB']]],
    'marcar más de lo que hay' => ['wordsearch', fn () => ['found' => array_fill(0, 4, [0, 0, 0, 3])]],
    'línea torcida' => ['wordsearch', fn () => ['found' => [[0, 0, 1, 3]]]],
    'punto fuera de la imagen' => ['hotspot', fn (array $p) => ['points' => [$p['parts'][0]['id'] => [101, 5]]]],
    'punto que no es un número' => ['hotspot', fn (array $p) => ['points' => [$p['parts'][0]['id'] => ['5', 5]]]],
    'parte inventada' => ['hotspot', fn () => ['points' => ['x' => [5, 5]]]],
    'más marcas que cosas' => ['find_image', fn () => ['points' => [[1, 1], [2, 2], [3, 3]]]],
    'marca con tres números' => ['find_image', fn () => ['points' => [[1, 1, 1]]]],
    'opción inventada al comparar' => ['compare_slider', fn () => ['selected' => 'x']],
    'cosa que solo adorna' => ['board', fn (array $p) => ['places' => [thingOf($p, 'sun') => $p['targets'][0]]]],
    'lugar que no recibe' => ['board', fn (array $p) => ['places' => [$p['items'][0] => thingOf($p, 'sun')]]],
    'año fuera de la línea' => ['timeline', fn (array $p) => ['years' => [$p['events'][0]['id'] => 1900]]],
    'año como texto' => ['timeline', fn (array $p) => ['years' => [$p['events'][0]['id'] => '1821']]],
    'hecho inventado' => ['timeline', fn () => ['years' => ['x' => 1821]]],
    'barra más alta que la escala' => ['build_chart', fn (array $p) => ['values' => [$p['bars'][0]['id'] => 51]]],
    'barra inventada' => ['build_chart', fn () => ['values' => ['x' => 5]]],
    'distancia negativa' => ['slider_lab', fn () => ['distance' => -1]],
    'distancia como lista' => ['slider_lab', fn () => ['distance' => [1.5]]],
    'fórmula que no es texto' => ['symbolic', fn () => ['text' => ['x']]],
    'fórmula larguísima' => ['symbolic', fn () => ['text' => str_repeat('x+', 101)]],
    'líneas que no son texto' => ['stepwise', fn () => ['lines' => [['x = 5']]]],
    'menos líneas de las pedidas' => ['stepwise', fn () => ['lines' => ['x = 5']]],
    'caja con peso negativo' => ['balance', fn () => ['value' => -4]],
    'parte que no existe' => ['paint_parts', fn () => ['painted' => [8]]],
    'la misma parte dos veces' => ['paint_parts', fn () => ['painted' => [1, 1]]],
    'curva fuera del cuadro' => ['curve_drag', fn () => ['h' => 99, 'v' => 0, 'c' => 1]],
    'falta la unidad' => ['quantity', fn () => ['value' => '72', 'unit' => ' ']],
    'unidad que no existe' => ['quantity', fn () => ['value' => '72', 'unit' => 'frijoles']],
    'etapa inventada' => ['multi_stage', fn () => ['stages' => ['x' => ['value' => '1', 'unit' => '']]]],
    'unidad que no está en la lista' => ['multi_stage', fn (array $p) => ['stages' => [$p['stages'][0]['id'] => ['value' => '12', 'unit' => 'cm^2']]]],
    'gráfico inventado' => ['match_chart', fn (array $p) => ['pairs' => [$p['left'][0]['id'] => 'x']]],
    'desarrollo sin resultado final' => ['worked_solution', fn () => ['lines' => ['a', 'b'], 'final' => '']],
    'inciso inventado' => ['multi_part', fn () => ['parts' => ['x' => ['value' => '1']]]],
    'inciso que no es una respuesta' => ['multi_part', fn (array $p) => ['parts' => [$p['parts'][0]['id'] => 'x']]],
    'línea fuera de la sopa' => ['wordsearch', fn () => ['found' => [[0, 0, 0, 50]]]],
]);

it('lo que ve el alumno no trae la respuesta ni la deja adivinar', function (string $kind): void {
    $content = sampleContent($kind);
    $raw = built($kind);
    $q = dealt($kind);
    $type = KindCatalog::get($kind);
    $shown = $type->present($q->prompt, $q->secret, new Randomizer(new Mt19937(3)));
    $keys = [];
    array_walk_recursive($shown, function (mixed $v, int|string $k) use (&$keys): void {
        $keys[] = $k;
    });

    expect(array_diff(array_filter($keys, is_string(...)), ['id', 'text', 'slot', 'points', 'max_length', 'min_words', 'max_words',
        'passage', 'audio', 'max_seconds', 'total', 'rows', 'cols', 'number', 'row', 'col', 'down', 'length', 'shown', 'seconds', 'goal',
        'ratio', 'label', 'from', 'to', 'margin', 'max', 'step', 'unit', 'height',
        'min_lines', 'letters', 'constant', 'equation', 'letter', 'boxes', 'weights', 'shape', 'parts', 'family', 'moves', 'units', 'type', 'size', 'heights', 'final', 'name', 'wave',
        'background', 'drawing', 'color', 'plate', 'x', 'y', 'turn', 'many', 'image']))->toBe([])
        ->and(json_encode($shown))->not->toContain('secreto')->not->toContain('capital inca')->not->toContain('RESERVADO');
    // La misma semilla da lo mismo: recargar no vuelve a barajar
    expect($type->present($q->prompt, $q->secret, new Randomizer(new Mt19937(3))))->toBe($shown);
    // Y el formulario recupera lo que escribió el docente
    expect($type->form($raw->prompt, $raw->secret, $raw->feedback))->toMatchArray(match ($kind) {
        'match', 'order', 'drag_words', 'reading', 'audio_single', 'dictation', 'audio_dialog', 'speak', 'drag_classify', 'mark_words', 'crossword', 'wordsearch', 'memory_pairs', 'recall_cards', 'time_attack',
        'hotspot', 'find_image', 'compare_slider', 'paused_scene', 'branched_story', 'branched_clinical' => $content,
        'short_text' => [...$content, 'case_sensitive' => false],
        default => [],
    });
    // Las cifras vuelven como números, enteros o con decimales
    if (in_array($kind, ['board', 'timeline', 'build_chart', 'slider_lab', 'symbolic', 'stepwise', 'balance', 'paint_parts', 'curve_drag', 'quantity', 'multi_stage', 'match_chart', 'worked_solution', 'multi_part'], true)) {
        expect($type->form($raw->prompt, $raw->secret, $raw->feedback))->toEqual($content);
    }
})->with(KindCatalog::codes());

it('el formulario se abre siempre en el orden en que lo escribió el docente', function (string $kind): void {
    $type = KindCatalog::get($kind);
    $forms = array_map(function (int $seed) use ($type, $kind): array {
        $raw = $type->build(sampleContent($kind), new Ids($seed));

        return $type->form($raw->prompt, $raw->secret, $raw->feedback);
    }, range(1, 25));
    foreach ($forms as $form) {
        expect($form)->toEqual($forms[0]);
    }
})->with(KindCatalog::codes());

it('los identificadores no siguen el orden en que se escribió', function (): void {
    $orders = [];
    foreach (range(1, 30) as $seed) {
        $built = KindCatalog::get('order')->build(sampleContent('order'), new Ids($seed));
        $orders[] = array_column($built->prompt['items'], 'text') === sampleContent('order')['items'];
        foreach (range(1, 20) as $shuffle) {
            $shown = KindCatalog::get('order')->present($built->prompt, $built->secret, new Randomizer(new Mt19937($shuffle)));
            expect(array_column($shown['items'], 'id'))->not->toBe($built->secret['sequence']);
        }
    }
    expect(count(array_filter($orders)))->toBeLessThan(8);
});

it('dos fichas con el mismo texto valen lo mismo', function (): void {
    $q = built('drag_words', ['text' => '[la] mesa y [la] silla', 'distractors' => ['el']]);
    [$a, $b] = array_values(array_column(array_filter($q->prompt['bank'], fn (array $c): bool => $c['text'] === 'la'), 'id'));
    $slots = array_keys($q->secret['slots']);
    $type = KindCatalog::get('drag_words');

    foreach ([[$a, $b], [$b, $a]] as $chips) {
        expect($type->grade($q->prompt, $q->secret, ['slots' => array_combine($slots, $chips)]))->toEqual(1);
    }
});

it('explica solo el error que cometió', function (): void {
    $q = built('multi');
    $wrong = KindCatalog::get('multi')->mistakes($q->secret, respond('multi', $q->prompt, ['2', '4']));
    expect(array_values(array_intersect_key($q->feedback, array_flip($wrong))))->toBe(['Es 2 × 2.']);
});

it('en una lámina para tocar, dos cosas iguales valen lo mismo y tocarlo todo no da puntos', function (): void {
    $type = KindCatalog::get('board');
    $q = built('board', touchBoard([['ball', 'correct'], ['ball', 'correct'], ['ball', 'wrong'], ['tree', 'wrong'], ['sun', 'decor']]));
    $ids = array_column($q->prompt['elements'], 'id');
    $grade = fn (int ...$at): float => $type->grade($q->prompt, $q->secret, $type->read($q->prompt, ['selected' => array_map(fn (int $i): string => $ids[$i], $at)]));

    expect($q->prompt['many'])->toBeTrue()->and($grade(0, 1))->toEqual(1)->and($grade(0, 2))->toEqual(1)->and($grade(0))->toEqual(0.5)
        ->and($grade(0, 3))->toEqual(0)->and($grade(0, 1, 2))->toEqual(0.5)->and($grade(0, 1, 2, 3))->toEqual(0);
    expect(fn () => $grade(4))->toThrow(InvalidResponse::class);
});

it('una lámina no dice a dónde va cada cosa ni cuál sobra', function (): void {
    $q = built('board');
    $shown = KindCatalog::get('board')->present($q->prompt, $q->secret, new Randomizer(new Mt19937(3)));
    expect(array_keys($shown))->toBe(['background', 'image', 'elements', 'items', 'targets', 'many'])
        ->and(json_encode($shown['elements']))->not->toContain('"to"')->not->toContain('"role"')->and($shown['items'])->toHaveCount(3);
});

it('si solo una es correcta, no se pueden tocar dos', function (): void {
    $type = KindCatalog::get('board');
    $q = built('board', touchBoard([['fish', 'correct'], ['dog', 'wrong'], ['cat', 'wrong']]));
    expect($type->tries($q->prompt))->toBe(2)->and(fn () => $type->read($q->prompt, ['selected' => array_slice($q->prompt['items'], 0, 2)]))->toThrow(InvalidResponse::class);
    expect($type->tries(built('board', touchBoard([['fish', 'correct'], ['dog', 'wrong']]))->prompt))->toBe(1);
});

it('con un solo lugar, el docente no tiene que decir a dónde va cada cosa', function (): void {
    $q = built('board', touchBoard([['basket', 'target'], ['apple', 'move'], ['ball', 'wrong']]));
    expect($q->secret['places'])->toBe([$q->prompt['elements'][1]['id'] => $q->prompt['targets'][0]]);
});

it('no da otra oportunidad cuando fallar ya dice la respuesta', function (): void {
    $two = built('single', ['options' => [['text' => 'Sí', 'correct' => true], ['text' => 'No']]]);
    $one = built('tf', ['statements' => [['text' => 'x', 'value' => true]]]);
    expect(KindCatalog::get('single')->tries($two->prompt))->toBe(1)->and(KindCatalog::get('tf')->tries($one->prompt))->toBe(1)
        ->and(KindCatalog::get('single')->tries(built('single')->prompt))->toBe(2);
});

it('rechaza lo que el docente dejó a medias, y dice dónde', function (string $kind, array $content, string $field): void {
    try {
        built($kind, $content);
    } catch (ValidationException $e) {
        expect(array_keys($e->errors()))->toContain("content.$field");

        return;
    }
    $this->fail('Aceptó un contenido inválido.');
})->with([
    'sin correcta' => ['single', ['options' => [['text' => 'a'], ['text' => 'b']]], 'options'],
    'dos correctas' => ['single', ['options' => [['text' => 'a', 'correct' => true], ['text' => 'b', 'correct' => true]]], 'options'],
    'opción vacía' => ['single', ['options' => [['text' => 'a', 'correct' => true], ['text' => '']]], 'options.1.text'],
    'opción repetida' => ['multi', ['options' => [['text' => 'a', 'correct' => true], ['text' => ' a']]], 'options.1.text'],
    'todas correctas' => ['multi', ['options' => [['text' => 'a', 'correct' => true], ['text' => 'b', 'correct' => true]]], 'options'],
    'afirmación sin valor' => ['tf', ['statements' => [['text' => 'a', 'value' => null]]], 'statements.0.value'],
    'una sola pareja' => ['match', ['pairs' => [['left' => 'a', 'right' => 'b']]], 'pairs'],
    'sobra una que no sobra' => ['match', ['pairs' => [['left' => 'a', 'right' => 'b'], ['left' => 'c', 'right' => 'd']], 'extras' => ['b']], 'extras.0'],
    'dos elementos para ordenar' => ['order', ['items' => ['a', 'b']], 'items'],
    'elemento repetido' => ['order', ['items' => ['a', 'b', 'a']], 'items.2'],
    'sin espacios' => ['drag_words', ['text' => 'Hola'], 'text'],
    'corchete suelto' => ['drag_words', ['text' => 'El [gato duerme'], 'text'],
    'corchetes vacíos' => ['drag_words', ['text' => 'El [] duerme'], 'text'],
    'una sola ficha' => ['drag_words', ['text' => 'El [gato] duerme'], 'distractors'],
    'resultado que no es número' => ['numeric', ['value' => 'cinco'], 'value'],
    'resultado de dos lecturas' => ['numeric', ['value' => '1,500'], 'value'],
    'margen negativo' => ['numeric', ['value' => '5', 'tolerance' => '-1'], 'tolerance'],
    'sin respuesta válida' => ['short_text', ['accepted' => []], 'accepted'],
    'sin criterios' => ['essay', ['criteria' => []], 'criteria'],
    'pregunta sin correcta' => ['reading', ['passage' => 'x', 'questions' => [['text' => 'a', 'options' => [['text' => 'b'], ['text' => 'c']]]]], 'questions.0.options'],
    'pregunta con opción repetida' => ['reading', ['passage' => 'x', 'questions' => [['text' => 'a', 'options' => [['text' => 'b', 'correct' => true], ['text' => 'b']]]]], 'questions.0.options.1.text'],
    'sin lectura' => ['reading', ['questions' => []], 'passage'],
    'sin audio' => ['audio_single', ['options' => [['text' => 'a', 'correct' => true], ['text' => 'b']]], 'audio'],
    'dictado sin palabras' => ['dictation', ['audio' => ['id' => '01900000-0000-7000-8000-000000000001'], 'text' => '...'], 'text'],
    'grabación de una hora' => ['speak', ['max_seconds' => 3600, 'criteria' => [['text' => 'a', 'points' => 1]]], 'max_seconds'],
    'un solo grupo' => ['drag_classify', ['groups' => [['name' => 'a', 'items' => ['b', 'c', 'd']]]], 'groups'],
    'elemento en dos grupos' => ['drag_classify', ['groups' => [['name' => 'a', 'items' => ['x', 'y']], ['name' => 'b', 'items' => ['x']]]], 'groups.1.items.0'],
    'nada que marcar' => ['mark_words', ['text' => 'Hola a todos'], 'text'],
    'todo marcado' => ['mark_words', ['text' => '[Hola]'], 'text'],
    'palabra que no cruza' => ['crossword', ['words' => [['answer' => 'sol', 'clue' => 'a'], ['answer' => 'luz', 'clue' => 'b'], ['answer' => 'mmm', 'clue' => 'c']]], 'words.2.answer'],
    'palabra con espacio' => ['crossword', ['words' => [['answer' => 'buen día', 'clue' => 'a'], ['answer' => 'luz', 'clue' => 'b'], ['answer' => 'sol', 'clue' => 'c']]], 'words.0.answer'],
    'pista que dice la respuesta' => ['crossword', ['words' => [['answer' => 'día', 'clue' => 'El dia tiene 24 horas'], ['answer' => 'luz', 'clue' => 'b'], ['answer' => 'sol', 'clue' => 'c']]], 'words.0.clue'],
    'palabra dentro de otra' => ['wordsearch', ['words' => [['word' => 'camino'], ['word' => 'mina'], ['word' => 'cam']]], 'words.2.word'],
    'dos parejas de memoria' => ['memory_pairs', ['pairs' => [['a' => 'a', 'b' => 'b'], ['a' => 'c', 'b' => 'd']]], 'pairs'],
    'carta repetida' => ['memory_pairs', ['pairs' => [['a' => 'a', 'b' => 'b'], ['a' => 'c', 'b' => 'b'], ['a' => 'e', 'b' => 'f']]], 'pairs.1.b'],
    'tarjeta sin reverso' => ['recall_cards', ['cards' => [['front' => 'a', 'back' => 'b'], ['front' => 'c', 'back' => ''], ['front' => 'd', 'back' => 'e']]], 'cards.1.back'],
    'sin operaciones' => ['time_attack', ['operations' => [], 'level' => 1, 'seconds' => 60, 'goal' => 5], 'operations'],
    'lámina sin correcta' => ['board', touchBoard([['fish', 'wrong'], ['dog', 'wrong']]), 'elements'],
    'lámina con todas correctas' => ['board', touchBoard([['fish', 'correct'], ['dog', 'correct']]), 'elements'],
    'lámina sin nada que hacer' => ['board', touchBoard([['fish', 'decor']]), 'elements'],
    'se arrastra y no hay dónde' => ['board', touchBoard([['fish', 'move']]), 'elements'],
    'dos lugares y no dice a cuál' => ['board', touchBoard([['basket', 'target'], ['box', 'target'], ['fish', 'move']]), 'elements.2.to'],
    'va a algo que no recibe' => ['board', touchBoard([['basket', 'target'], ['box', 'target'], ['fish', 'move', 'k3'], ['sun', 'decor']]), 'elements.2.to'],
    'tocar y arrastrar a la vez' => ['board', touchBoard([['basket', 'target'], ['fish', 'move'], ['dog', 'correct']]), 'elements'],
    'cosa que no se acierta con el dedo' => ['board', ['background' => 'white', 'elements' => [['key' => 'a', 'type' => 'drawing', 'drawing' => 'fish', 'x' => 1, 'y' => 1, 'size' => 5, 'role' => 'correct']]], 'elements.0.size'],
    'texto vacío' => ['board', ['background' => 'white', 'elements' => [['key' => 'a', 'type' => 'text', 'text' => '', 'x' => 1, 'y' => 1, 'size' => 9, 'role' => 'correct']]], 'elements.0.text'],
    'foto sin elegir' => ['board', ['background' => 'white', 'elements' => [['key' => 'a', 'type' => 'image', 'x' => 1, 'y' => 1, 'size' => 20, 'role' => 'correct']]], 'elements.0.image'],
    'fondo inventado' => ['board', ['background' => 'url(x)', 'elements' => []], 'background'],
    'sin imagen' => ['hotspot', ['spots' => [['name' => 'a', 'x' => 1, 'y' => 1, 'r' => 5]]], 'image'],
    'sin puntos' => ['find_image', ['image' => ['id' => '01900000-0000-7000-8000-000000000002', 'ratio' => 1], 'spots' => []], 'spots'],
    'punto sin nombre' => ['hotspot', ['image' => ['id' => '01900000-0000-7000-8000-000000000002', 'ratio' => 1], 'spots' => [['name' => '', 'x' => 1, 'y' => 1, 'r' => 5]]], 'spots.0.name'],
    'una sola imagen para comparar' => ['compare_slider', ['before' => ['image' => ['id' => '01900000-0000-7000-8000-000000000002'], 'label' => 'a'], 'after' => ['label' => 'b'], 'options' => []], 'after.image'],
    'hecho fuera de la línea' => ['timeline', ['events' => [['text' => 'a', 'year' => 1821], ['text' => 'b', 'year' => 1900]], 'from' => 1800, 'to' => 1850, 'margin' => 1], 'events.1.year'],
    'margen que regala la respuesta' => ['timeline', ['events' => [['text' => 'a', 'year' => 1821], ['text' => 'b', 'year' => 1830]], 'from' => 1800, 'to' => 1850, 'margin' => 20], 'margin'],
    'línea al revés' => ['timeline', ['events' => [['text' => 'a', 'year' => 1821], ['text' => 'b', 'year' => 1830]], 'from' => 1850, 'to' => 1800, 'margin' => 1], 'to'],
    'barra que no cae en la escala' => ['build_chart', ['bars' => [['label' => 'a', 'value' => 5], ['label' => 'b', 'value' => 7]], 'max' => 50, 'step' => 5], 'bars.1.value'],
    'escala que no se divide' => ['build_chart', ['bars' => [['label' => 'a', 'value' => 5], ['label' => 'b', 'value' => 7]], 'max' => 50, 'step' => 7], 'step'],
    'escalera de un metro' => ['slider_lab', ['height' => 1, 'margin' => 0.2], 'height'],
    'escena sin pausas' => ['paused_scene', ['scenes' => [['text' => 'a', 'question' => null]]], 'scenes'],
    'pausa sin correcta' => ['paused_scene', ['scenes' => [['text' => 'a', 'question' => ['text' => 'b', 'options' => [['text' => 'c'], ['text' => 'd']]]]]], 'scenes.0.question.options'],
    'pausa sin pregunta' => ['paused_scene', ['scenes' => [['text' => 'a', 'question' => ['text' => '', 'options' => [['text' => 'c', 'correct' => true], ['text' => 'd']]]]]], 'scenes.0.question.text'],
    'historia que vuelve atrás' => ['branched_story', ['scenes' => [['text' => 'a', 'options' => [['text' => 'b', 'to' => 0], ['text' => 'c', 'to' => 1]]], ['text' => 'd', 'ending' => 'bad'], ['text' => 'e', 'ending' => 'good']]], 'scenes.0.options.0.to'],
    'escena a la que nadie llega' => ['branched_story', ['scenes' => [['text' => 'a', 'options' => [['text' => 'b', 'to' => 1], ['text' => 'c', 'to' => 1]]], ['text' => 'd', 'ending' => 'good'], ['text' => 'e', 'ending' => 'bad']]], 'scenes.2.text'],
    'historia sin final' => ['branched_story', ['scenes' => [['text' => 'a', 'options' => [['text' => 'b', 'to' => 1], ['text' => 'c', 'to' => 2]]], ['text' => 'd', 'ending' => 'good'], ['text' => 'e', 'ending' => '']]], 'scenes.2.ending'],
    'historia sin buen final' => ['branched_story', ['scenes' => [['text' => 'a', 'options' => [['text' => 'b', 'to' => 1], ['text' => 'c', 'to' => 2]]], ['text' => 'd', 'ending' => 'bad'], ['text' => 'e', 'ending' => 'fair']]], 'scenes'],
    'caso sin exámenes que hagan falta' => ['branched_clinical', ['text' => 'a', 'exams' => [['name' => 'b', 'result' => 'c'], ['name' => 'd', 'result' => 'e']], 'options' => [['text' => 'a', 'correct' => true], ['text' => 'b']]], 'exams'],
    'caso sin decisión correcta' => ['branched_clinical', ['text' => 'a', 'exams' => [['name' => 'b', 'result' => 'c', 'useful' => true], ['name' => 'd', 'result' => 'e']], 'options' => [['text' => 'a'], ['text' => 'b']]], 'options'],
    'variable repetida' => ['quantity', ['variables' => [['name' => 'a', 'from' => 1, 'to' => 2, 'step' => 1], ['name' => 'a', 'from' => 1, 'to' => 2, 'step' => 1]], 'formula' => 'a'], 'variables.1.name'],
    'variable que ya significa otra cosa' => ['quantity', ['variables' => [['name' => 'e', 'from' => 1, 'to' => 2, 'step' => 1]], 'formula' => 'e'], 'variables.0.name'],
    'condición imposible' => ['quantity', ['variables' => [['name' => 'a', 'from' => 1, 'to' => 2, 'step' => 1]], 'rules' => 'a > 5', 'formula' => 'a'], 'rules'],
    'condición que no se entiende' => ['quantity', ['variables' => [['name' => 'a', 'from' => 1, 'to' => 2, 'step' => 1]], 'rules' => 'a es par', 'formula' => 'a'], 'rules'],
    'fórmula que divide entre cero' => ['quantity', ['variables' => [['name' => 'a', 'from' => 0, 'to' => 2, 'step' => 1]], 'formula' => '1/a'], 'formula'],
    'fórmula con una letra sin declarar' => ['quantity', ['formula' => '2*k'], 'formula'],
    'unidad desconocida' => ['quantity', ['formula' => '2', 'unit' => 'soles'], 'unit'],
    'unidad repetida' => ['quantity', ['formula' => '2', 'unit' => 'm', 'others' => ['m']], 'others'],
    'ecuación sin igual' => ['stepwise', ['equation' => '3x + 4', 'min_lines' => 2], 'equation'],
    'ecuación con dos incógnitas' => ['stepwise', ['equation' => '3x + y = 4', 'min_lines' => 2], 'equation'],
    'balanza que no se puede saber' => ['balance', ['left' => ['boxes' => 2, 'weights' => 1], 'right' => ['boxes' => 2, 'weights' => 1]], 'left.boxes'],
    'balanza que no da entero' => ['balance', ['left' => ['boxes' => 2, 'weights' => 0], 'right' => ['boxes' => 0, 'weights' => 5]], 'left.weights'],
    'pintar más de las que hay' => ['paint_parts', ['shape' => 'bar', 'parts' => 4, 'needed' => 5], 'needed'],
    'barra de 40 partes' => ['paint_parts', ['shape' => 'bar', 'parts' => 40, 'needed' => 5], 'parts'],
    'curva que ya está en su sitio' => ['curve_drag', ['family' => 'line', 'v' => 0, 'c' => 1], 'v'],
    'una sola etapa' => ['multi_stage', ['stages' => [['text' => 'a', 'formula' => '1']]], 'stages'],
    'etapa que usa la siguiente' => ['multi_stage', ['stages' => [['text' => 'a', 'formula' => 'r2'], ['text' => 'b', 'formula' => '1']]], 'stages.0.formula'],
    'gráfico repetido' => ['match_chart', ['type' => 'curve', 'size' => 5, 'pairs' => [['text' => 'a', 'data' => '2x'], ['text' => 'b', 'data' => 'x+x']]], 'pairs.1.data'],
    'curva mal escrita' => ['match_chart', ['type' => 'curve', 'size' => 5, 'pairs' => [['text' => 'a', 'data' => '2x+'], ['text' => 'b', 'data' => 'x']]], 'pairs.0.data'],
    'barras con letras' => ['match_chart', ['type' => 'bars', 'size' => 5, 'pairs' => [['text' => 'a', 'data' => '1, dos'], ['text' => 'b', 'data' => '1, 2']]], 'pairs.0.data'],
    'desarrollo sin criterios' => ['worked_solution', ['min_lines' => 2, 'criteria' => []], 'criteria'],
    'circuito con un nombre repetido' => ['multi_part', circuit([['V', 'A', '5'], ['R', 'A', '5']]), 'elements.1.name'],
    'circuito imposible' => ['multi_part', circuit([['V', 'A', '5'], ['V', 'B', '6']]), 'elements'],
    'resistencia negativa' => ['multi_part', circuit([['V', 'A', '5'], ['R', 'B', '-6']]), 'elements.1.value'],
    'inciso de un elemento que no está' => ['multi_part', circuit([['V', 'A', '5'], ['R', 'B', '6']], 'Z'), 'parts.0.element'],
    'máximo menor que mínimo' => ['essay', ['min_words' => 50, 'max_words' => 10, 'criteria' => [['text' => 'a', 'points' => 1]]], 'max_words'],
]);

it('lee los números como los escribe una persona', function (string $text, array $readings): void {
    expect(NumberText::readings($text))->toEqualWithDelta($readings, 1e-12);
})->with([
    ['12', [12.0]], ['-3.5', [-3.5]], ['−3,5', [-3.5]], [' 3 / 4 ', [0.75]], ['.5', [0.5]], ['1 500', [1500.0]], ['1,234.5', [1234.5]], ['1.234,5', [1234.5]],
    ['1,500', [1.5, 1500.0]], ['1.500.000', [1500000.0]], ['0,125', [0.125]], ['6.02e3', [6020.0]], ['6,02 × 10^3', [6020.0]], ['2·10^-3', [0.002]],
    ['1/0', []], ['', []], ['abc', []], ['1.2.3', []], ['--1', []], ['1e999', []],
]);

it('quita tildes, pero no confunde la eñe', function (): void {
    expect(PlainText::same('año', 'ano', false, false))->toBeFalse()
        ->and(PlainText::same('Pingüino', 'pinguino', false, false))->toBeTrue()
        ->and(PlainText::same('mamá', 'mama', false, true))->toBeFalse()
        ->and(PlainText::words('Hola, ¿qué tal? 3.5 m²'))->toBe(5);
});

it('la sopa de letras corrige lo que se lee, en cualquier sentido', function (): void {
    $q = built('wordsearch');
    $type = KindCatalog::get('wordsearch');
    $lines = array_column($q->secret['written'], 'line');
    $grade = fn (array $found): float => round($type->grade($q->prompt, $q->secret, $type->read($q->prompt, ['found' => $found])), 4);
    $back = fn (array $l): array => [$l[2], $l[3], $l[0], $l[1]];

    expect($grade($lines))->toBe(1.0)->and($grade(array_map($back, $lines)))->toBe(1.0)->and($grade([$lines[1]]))->toBe(0.3333)
        // La misma palabra dos veces cuenta una
        ->and($grade([$lines[1], $back($lines[1])]))->toBe(0.3333)->and($grade([[0, 0, 0, 0]]))->toBe(0.0);
});

it('arma crucigramas y sopas correctos con cualquier semilla', function (): void {
    $words = ['corazon', 'pulmon', 'riñon', 'estomago', 'higado', 'cerebro', 'piel', 'hueso', 'sangre', 'musculo'];
    foreach (range(1, 25) as $seed) {
        $crossword = KindCatalog::get('crossword')->build(['words' => array_map(fn (string $w): array => ['answer' => $w, 'clue' => 'Pista'], $words)], new Ids($seed));
        $cells = [];
        foreach ($crossword->prompt['entries'] as $entry) {
            foreach (CrosswordLayout::cells($entry, $entry['length']) as $i => $cell) {
                $letter = mb_substr($crossword->secret['answers'][$entry['id']], $i, 1);
                expect($cells[$cell] ?? $letter)->toBe($letter);
                $cells[$cell] = $letter;
            }
        }
        expect($crossword->prompt['cols'])->toBeLessThanOrEqual(12);
        // Ninguna fila ni columna forma una palabra que no esté en la lista
        foreach ([[0, 1], [1, 0]] as [$dr, $dc]) {
            foreach (array_keys($cells) as $cell) {
                [$r, $c] = array_map(intval(...), explode(',', $cell));
                if (isset($cells[($r - $dr).','.($c - $dc)])) {
                    continue;
                }
                for ($run = ''; isset($cells["$r,$c"]); $r += $dr, $c += $dc) {
                    $run .= $cells["$r,$c"];
                }
                expect(mb_strlen($run) === 1 || in_array($run, $crossword->secret['answers'], true))->toBeTrue($run);
            }
        }

        $soup = KindCatalog::get('wordsearch')->build(['words' => array_map(fn (string $w): array => ['word' => $w], array_slice($words, 0, 8))], new Ids($seed));
        expect(count($soup->prompt['grid']))->toBeLessThanOrEqual(12)->and(array_unique(array_map(mb_strlen(...), $soup->prompt['grid'])))->toBe([count($soup->prompt['grid'])]);
        $type = KindCatalog::get('wordsearch');
        expect($type->grade($soup->prompt, $soup->secret, ['found' => array_column($soup->secret['written'], 'line')]))->toEqual(1);
    }
});

it('marcar palabras no deja ver cuáles son por cómo está cortado el texto', function (): void {
    $marked = built('mark_words', ['text' => 'Hoy [buenos días] a todos, 3.5 veces']);
    $plain = built('mark_words', ['text' => '[Hoy] buenos días a todos, 3.5 veces']);
    $shape = fn (array $tokens): array => array_map(fn (string|array $t): string => is_string($t) ? $t : $t['text'], $tokens);
    expect($shape($marked->prompt['tokens']))->toBe($shape($plain->prompt['tokens']))->and($marked->prompt['total'])->toBe(2);
});

/** Juega y devuelve el tablero. */
function play(string $kind, object $q, array $state, array $move, int $now = 0): array
{
    return KindCatalog::get($kind)->move($q->prompt, $q->secret, $state, $move, 7, $now);
}

it('memoria: solo se ven las cartas que se voltean, y termina al juntarlas todas', function (): void {
    $q = built('memory_pairs');
    $game = KindCatalog::get('memory_pairs');
    $state = $game->start($q->secret, 7);
    $view = fn (array $s): array => $game->view($q->prompt, $q->secret, $s, 7, 0);
    expect(array_filter(array_column($view($state)['cards'], 'text')))->toBe([])->and($game->start($q->secret, 7))->toBe($state);

    $place = array_flip($state['order']);
    // Dos que no son pareja se ven, y se tapan al tocar la siguiente
    $state = play('memory_pairs', $q, play('memory_pairs', $q, $state, ['card' => $place[0]]), ['card' => $place[2]]);
    expect(array_filter(array_column($view($state)['cards'], 'text')))->toHaveCount(2)->and($view($state))->toMatchArray(['tries' => 1, 'found' => 0]);
    $state = play('memory_pairs', $q, $state, ['card' => $place[0]]);
    expect(array_filter(array_column($view($state)['cards'], 'text')))->toHaveCount(1);
    foreach ([['card' => $place[0]], ['card' => 99], ['card' => '1'], []] as $bad) {
        expect(fn () => play('memory_pairs', $q, $state, $bad))->toThrow(InvalidResponse::class);
    }

    $state = play('memory_pairs', $q, $state, ['card' => $place[1]]);
    expect($game->grade($q->prompt, $q->secret, $state))->toEqualWithDelta(1 / 3, 0.001)->and($game->over(play('memory_pairs', $q, $state, ['stop' => true])))->toBeTrue()
        ->and(fn () => play('memory_pairs', $q, $state, ['card' => $place[1]]))->toThrow(InvalidResponse::class);
    foreach ([2, 3, 4, 5] as $card) {
        $state = play('memory_pairs', $q, $state, ['card' => $place[$card]]);
    }
    expect($game->over($state))->toBeTrue()->and($game->grade($q->prompt, $q->secret, $state))->toEqual(1);
});

it('tarjetas: el reverso llega al voltear y la que no sabía vuelve', function (): void {
    $q = built('recall_cards');
    $game = KindCatalog::get('recall_cards');
    $state = $game->start($q->secret, 7);
    $view = fn (array $s): array => $game->view($q->prompt, $q->secret, $s, 7, 0);
    $first = $view($state)['front'];
    expect($view($state)['back'])->toBeNull()->and(fn () => play('recall_cards', $q, $state, ['known' => true]))->toThrow(InvalidResponse::class);

    $state = play('recall_cards', $q, $state, ['flip' => true]);
    expect($view($state)['back'])->toStartWith('RESERVADO')->and(fn () => play('recall_cards', $q, $state, ['known' => 'sí']))->toThrow(InvalidResponse::class);
    $state = play('recall_cards', $q, $state, ['known' => false]);
    $seen = [];
    while (! $game->over($state)) {
        $seen[] = $view($state)['front'];
        $state = play('recall_cards', $q, play('recall_cards', $q, $state, ['flip' => true]), ['known' => true]);
    }
    expect($seen)->toHaveCount(3)->and(end($seen))->toBe($first)->and($game->grade($q->prompt, $q->secret, $state))->toEqual(1);
});

it('contrarreloj: el servidor lleva el tiempo, corrige y ajusta la dificultad', function (): void {
    $q = built('time_attack');
    $game = KindCatalog::get('time_attack');
    $solve = function (string $text): int {
        [$a, $sign, $b] = explode(' ', $text);

        return match ($sign) {
            '+' => $a + $b, '×' => $a * $b
        };
    };
    $view = fn (array $s, int $now): array => $game->view($q->prompt, $q->secret, $s, 7, $now);
    $state = $game->start($q->secret, 7);
    expect($view($state, 0))->toMatchArray(['operation' => null, 'left' => null])->and(fn () => play('time_attack', $q, $state, ['value' => 1]))->toThrow(InvalidResponse::class);

    $state = play('time_attack', $q, $state, ['start' => true], 1000);
    expect($view($state, 11000)['left'])->toBe(50000);
    foreach ([1, 2, 3] as $i) {
        $state = play('time_attack', $q, $state, ['value' => $solve($view($state, 0)['operation'])], 1000 * $i);
    }
    expect($state)->toMatchArray(['hits' => 3, 'level' => 2, 'over' => false])->and($game->grade($q->prompt, $q->secret, $state))->toBe(0.75);
    $state = play('time_attack', $q, $state, ['value' => -1], 5000);
    expect($state)->toMatchArray(['misses' => 1, 'level' => 1])->and($state['last']['right'])->toBeFalse()
        ->and(fn () => play('time_attack', $q, $state, ['value' => '5']))->toThrow(InvalidResponse::class);

    // La última, enviada justo al final, cuenta; una tardía, no
    $right = ['value' => $solve($view($state, 0)['operation'])];
    expect(play('time_attack', $q, $state, $right, 61500))->toMatchArray(['hits' => 4, 'over' => true])
        ->and(play('time_attack', $q, $state, $right, 70000))->toMatchArray(['hits' => 3, 'over' => true]);
});

it('las operaciones salen exactas y sin negativos', function (): void {
    $q = built('time_attack', ['operations' => ['subtract', 'divide'], 'level' => 3, 'seconds' => 60, 'goal' => 4]);
    $game = KindCatalog::get('time_attack');
    $state = [...$game->start($q->secret, 7), 'started' => 0, 'level' => 6];
    foreach (range(0, 200) as $asked) {
        $text = $game->view($q->prompt, $q->secret, [...$state, 'asked' => $asked], 7, 0)['operation'];
        [$a, $sign, $b] = explode(' ', $text);
        expect($sign === '÷' ? $a % $b : $a < $b)->toBe($sign === '÷' ? 0 : false);
    }
});

it('decisiones: cada escena llega al elegir, y el final da la nota', function (array $choices, float $grade): void {
    $q = built('branched_story');
    $game = KindCatalog::get('branched_story');
    $state = $game->start($q->secret, 7);
    $view = fn (array $s): array => $game->view($q->prompt, $q->secret, $s, 7, 0);
    expect(json_encode($view($state)))->not->toContain('RESERVADO');

    foreach ($choices as $text) {
        foreach ([['option' => 'x'], ['option' => 0], []] as $bad) {
            expect(fn () => play('branched_story', $q, $state, $bad))->toThrow(InvalidResponse::class);
        }
        $state = play('branched_story', $q, $state, ['option' => idOf($view($state)['options'], $text)]);
    }
    expect($game->over($state))->toBeTrue()->and((float) $game->grade($q->prompt, $q->secret, $state))->toBe($grade)->and(array_column($view($state)['path'], 'text'))->toBe($choices)
        ->and(array_column($game->solution($q->secret)['path'], 'text'))->toBe(['Avisar', 'Salir']);
})->with(['buen final' => [['Avisar', 'Salir'], 1.0], 'final regular' => [['Avisar', 'Volver por la mochila'], 0.5], 'mal final' => [['Seguir'], 0.0]]);

it('escena con pausas: no avanza sin responder, y cada pausa se responde una vez', function (array $picks, float $grade): void {
    $q = built('paused_scene');
    $game = KindCatalog::get('paused_scene');
    $state = $game->start($q->secret, 7);
    $view = fn (array $s): array => $game->view($q->prompt, $q->secret, $s, 7, 0);
    $first = $view($state);
    expect(json_encode($first))->not->toContain('RESERVADO')->and($first['pause']['right'])->toBeNull()
        ->and(fn () => play('paused_scene', $q, $state, ['next' => true]))->toThrow(InvalidResponse::class);

    $state = play('paused_scene', $q, $state, ['pick' => idOf($first['pause']['options'], $picks[0])]);
    expect($view($state)['pause'])->toMatchArray(['right' => idOf($first['pause']['options'], 'Vapor'), 'note' => 'RESERVADO: es vapor.'])
        ->and(fn () => play('paused_scene', $q, $state, ['pick' => idOf($first['pause']['options'], 'Vapor')]))->toThrow(InvalidResponse::class);
    $state = play('paused_scene', $q, play('paused_scene', $q, $state, ['next' => true]), ['next' => true]);
    $state = play('paused_scene', $q, $state, ['pick' => idOf($view($state)['pause']['options'], $picks[1])]);
    expect($game->over($state))->toBeFalse();
    $state = play('paused_scene', $q, $state, ['next' => true]);
    expect($game->over($state))->toBeTrue()->and((float) $game->grade($q->prompt, $q->secret, $state))->toBe($grade);
})->with(['correcta' => [['Vapor', 'Llueve'], 1.0], 'parcial' => [['Humo', 'Llueve'], 0.5], 'incorrecta' => [['Humo', 'Nada'], 0.0]]);

it('caso clínico: el resultado llega al pedir el examen, y pedir de más descuenta', function (array $exams, string $decision, float $grade): void {
    $q = built('branched_clinical');
    $game = KindCatalog::get('branched_clinical');
    $state = $game->start($q->secret, 7);
    $view = fn (array $s): array => $game->view($q->prompt, $q->secret, $s, 7, 0);
    expect(json_encode($view($state)))->not->toContain('RESERVADO')->not->toContain('useful');
    $id = fn (string $name): string => array_column($view($state)['exams'], 'id', 'name')[$name];

    foreach ($exams as $name) {
        $state = play('branched_clinical', $q, $state, ['exam' => $id($name)]);
        expect(fn () => play('branched_clinical', $q, $state, ['exam' => $id($name)]))->toThrow(InvalidResponse::class);
    }
    expect(array_filter(array_column($view($state)['exams'], 'result')))->toHaveCount(count($exams))
        ->and(fn () => play('branched_clinical', $q, $state, ['decide' => 'x']))->toThrow(InvalidResponse::class);
    $state = play('branched_clinical', $q, $state, ['decide' => idOf($q->prompt['options'], $decision)]);
    expect($game->over($state))->toBeTrue()->and((float) $game->grade($q->prompt, $q->secret, $state))->toBe($grade);
})->with([
    'correcta' => [['Hemograma', 'Ferritina'], 'Anemia', 1.0], 'pide todo' => [['Hemograma', 'Ferritina', 'Radiografía'], 'Anemia', 0.75],
    'adivina' => [[], 'Anemia', 0.5], 'estudia bien y falla' => [['Hemograma', 'Ferritina'], 'Fractura', 0.5], 'incorrecta' => [['Radiografía'], 'Fractura', 0.0],
]);
