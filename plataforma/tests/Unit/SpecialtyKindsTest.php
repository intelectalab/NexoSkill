<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\ComplexText;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\IntervalText;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Validation\ValidationException;
use Random\Engine\Mt19937;
use Random\Randomizer;

/** El puntaje de una respuesta, con los cambios que se le hagan al ejemplo. */
function score(string $kind, array $response, array $over = []): float
{
    $q = dealt($kind, [...sampleContent($kind), ...$over]);

    return round(KindCatalog::get($kind)->grade($q->prompt, $q->secret, readFully($kind, $q, $response)), 4);
}

function shown(string $kind, array $over = []): array
{
    $q = dealt($kind, [...sampleContent($kind), ...$over]);

    return KindCatalog::get($kind)->present($q->prompt, $q->secret, new Randomizer(new Mt19937(1)));
}

function rejects(string $kind, array $over, string $field): void
{
    try {
        built($kind, [...sampleContent($kind), ...$over]);
    } catch (ValidationException $e) {
        expect(array_keys($e->errors()))->toBe(["content.$field"]);

        return;
    }
    test()->fail("Se aceptó $kind");
}

it('corrige cada respuesta con su puntaje', function (string $kind, array $response, float $score, array $over = []): void {
    expect(score($kind, $response, $over))->toBe($score);
})->with([
    'caja: un sexto del lado' => ['fold_box', ['cut' => 4], 1],
    'caja: cerca vale la mitad' => ['fold_box', ['cut' => 5], 0.5],
    'caja: lejos' => ['fold_box', ['cut' => 8], 0],
    'tangente: vale en cualquiera de los dos puntos' => ['tangent', ['x' => -1.1], 1],
    'tangente: el otro' => ['tangent', ['x' => 1], 1],
    'tangente: no' => ['tangent', ['x' => 0], 0],
    'tangente: un punto donde solo toca' => ['tangent', ['x' => 0], 1, ['curve' => 'x^3']],
    'número y unidad' => ['split_quantity', ['value' => '33.3', 'unit' => 'MPa'], 1],
    'solo el número' => ['split_quantity', ['value' => '33.3', 'unit' => 'kN'], 0.5],
    'solo la unidad' => ['split_quantity', ['value' => '30', 'unit' => 'MPa'], 0.5],
    'otra unidad que mide lo mismo' => ['split_quantity', ['value' => '33333.3', 'unit' => 'kPa'], 1, ['others' => ['kPa', 'm']]],
    'sin redondear también vale' => ['split_quantity', ['value' => '33.3333', 'unit' => 'MPa'], 1],
    'verdadero con caso' => ['param_tf', ['value' => true], 1],
    'falso con caso' => ['param_tf', ['value' => false], 0],
    'matriz completa' => ['matrix', ['cells' => [['5.5'], ['1']]], 1],
    'matriz a medias' => ['matrix', ['cells' => [['11/2'], ['']]], 0.5],
    'suma de matrices' => ['matrix', ['cells' => [['2', '6'], ['0', '4']]], 1, ['operation' => 'add', 'given' => [['cells' => [['1', 'a'], ['0', '2']]], ['cells' => [['1', 'a'], ['0', '2']]]]]],
    'inversa' => ['matrix', ['cells' => [['-2', '1'], ['1.5', '-1/2']]], 1, ['operation' => 'inverse', 'given' => [['cells' => [['1', '2'], ['a', '4']]]]]],
    'inversa con decimales redondeados' => ['matrix', ['cells' => [['0.33', '0'], ['0', '1']]], 1, ['operation' => 'inverse', 'given' => [['cells' => [['a', '0'], ['0', '1']]]]]],
    'traspuesta' => ['matrix', ['cells' => [['1'], ['3']]], 1, ['operation' => 'transpose', 'given' => [['cells' => [['1', 'a']]]]]],
    'resultado escrito' => ['matrix', ['cells' => [['6', '1']]], 1, ['operation' => 'own', 'given' => [], 'result' => [['2*a', '1']]]],
    'raíces en cualquier orden' => ['value_set', ['text' => '-1 - 3i ; 3i - 1'], 1],
    'con más o menos' => ['value_set', ['text' => '−1 ± 3j'], 1],
    'falta una' => ['value_set', ['text' => '-1 + 3i'], 0.5],
    'escribir de más resta' => ['value_set', ['text' => '-1+3i; -1-3i; 4'], 0.5],
    'repetirla no suma' => ['value_set', ['text' => '-1+3i; -1+3i'], 0],
    'intervalo' => ['interval', ['text' => '[2, 4)'], 1],
    'intervalo como desigualdad' => ['interval', ['text' => '2 <= x < 4'], 1],
    'fallan solo los extremos' => ['interval', ['text' => '|x - 3| < 1'], 0.5],
    'otro intervalo' => ['interval', ['text' => '(1, 4)'], 0],
    'sin fin' => ['interval', ['text' => 'x > 2'], 1, ['high' => 'inf', 'with_low' => false]],
    'sin comienzo' => ['interval', ['text' => '(-inf; 4)'], 1, ['low' => '-inf']],
    'cortante' => ['diagram_draw', ['levels' => [20, -10]], 1],
    'cortante a medias' => ['diagram_draw', ['levels' => [20, 0]], 0.5],
    'momento' => ['diagram_draw', ['levels' => [40]], 1, ['diagram' => 'moment']],
    'f(t) y su gráfica' => ['time_function', ['text' => 'v(t) = 12(1 - e^(-0.5t))', 'start' => 0, 'end' => 12, 'tau' => 2], 1],
    'solo f(t)' => ['time_function', ['text' => '12 - 12e^(-t/2)'], 0.5],
    'solo la gráfica' => ['time_function', ['text' => '', 'start' => 0, 'end' => 12, 'tau' => 2.1], 0.5],
    'la gráfica con una cosa mal' => ['time_function', ['start' => 0, 'end' => 12, 'tau' => 4], 0.6667, ['ask' => 'graph']],
    'integral con su constante' => ['integral', ['text' => '3x^3 + C'], 1],
    'integral sin constante' => ['integral', ['text' => '3x^3'], 0],
    'fórmula con letras' => ['letter_formula', ['text' => '0.25*L*P'], 1],
    'función que cumple' => ['satisfies', ['text' => 'y = 2e^(3x)'], 1],
    'cumple la ecuación pero no la condición' => ['satisfies', ['text' => '5e^(3x)'], 0.5],
    'no cumple' => ['satisfies', ['text' => 'x + 2'], 0],
]);

it('en el trazo, cuenta los picos altos y resta las ondas bajas', function (): void {
    $q = dealt('trace_mark');
    $kind = KindCatalog::get('trace_mark');
    $beats = $kind->solution($q->secret)['marks'];
    $waves = array_values(array_diff(array_keys(shown('trace_mark')['spots']), $beats));

    expect($beats)->toHaveCount(4)->and(count($waves))->toBeGreaterThan(1)
        ->and(score('trace_mark', ['marks' => $beats]))->toBe(1.0)
        ->and(score('trace_mark', ['marks' => array_slice($beats, 1)]))->toBe(0.75)
        ->and(score('trace_mark', ['marks' => [...$beats, $waves[0]]]))->toBe(0.75)
        ->and(score('trace_mark', ['marks' => $waves]))->toBe(0.0);
    $two = ['ask' => 'two'];
    expect(score('trace_mark', ['marks' => [$beats[1], $beats[2]]], $two))->toBe(1.0)
        ->and(score('trace_mark', ['marks' => [$beats[0], $beats[2]]], $two))->toBe(0.0)
        ->and(score('trace_mark', ['marks' => $beats], $two))->toBe(0.0);
    // En cada sitio marcado, el trazo sube: a la altura de un pico o de una onda
    ['trace' => $trace, 'spots' => $spots] = shown('trace_mark');
    foreach ($spots as $i => $at) {
        expect($trace[(int) round($at / 0.005)])->toBeGreaterThan(in_array($i, $beats, true) ? 0.9 : 0.2);
    }
});

it('el compás vale en cualquier latido, pero no a medio camino', function (): void {
    // 60 por minuto: un segundo de pico a pico
    expect(score('trace_measure', ['from' => 0.4, 'to' => 1.4]))->toBe(1.0)
        ->and(score('trace_measure', ['from' => 2.4, 'to' => 1.42]))->toBe(1.0)
        ->and(score('trace_measure', ['from' => 0.7, 'to' => 1.7]))->toBe(0.0)
        ->and(score('trace_measure', ['from' => 0.4, 'to' => 1.2]))->toBe(0.0)
        ->and(score('trace_measure', ['from' => 1.075, 'to' => 1.355], ['ask' => 'pr', 'pr' => 0.28]))->toBe(1.0);
});

it('las opciones salen de los errores, sin repetirse', function (): void {
    $q = dealt('param_single');
    $options = array_column(shown('param_single')['options'], 'id', 'text');
    // 12 ÷ 3 y el error «4» dan lo mismo: ese no se ofrece
    expect(array_keys($options))->toEqualCanonicalizing(['4 A', '0.25 A', '36 A']);
    $kind = KindCatalog::get('param_single');
    expect($kind->grade($q->prompt, $q->secret, ['selected' => $options['4 A']]))->toBe(1.0)
        ->and($q->feedback[$kind->mistakes($q->secret, ['selected' => $options['0.25 A']])[0]])->toContain('invertiste');
});

it('una afirmación con caso sale verdadera cerca de la mitad de las veces', function (): void {
    $content = [...sampleContent('param_tf'), 'variables' => [['name' => 'a', 'from' => 1, 'to' => 60, 'step' => 1]]];
    $holds = array_column(built('param_tf', $content)->secret['variants'], 'holds');
    $true = count(array_filter($holds));
    expect($true)->toBeGreaterThan(0)->and(count($holds) - $true)->toBeLessThanOrEqual(2 * $true);
});

it('dice qué falló, sin decir la respuesta', function (string $kind, array $response, string $says): void {
    $q = dealt($kind);
    $type = KindCatalog::get($kind);
    $given = readFully($kind, $q, $response);
    $said = [...array_map(fn (string $id): string => $q->feedback[$id], $type->mistakes($q->secret, $given)), ...($type instanceof Explains ? $type->explain($q->prompt, $q->secret, $given) : [])];
    expect(implode(' ', $said))->toContain($says);
})->with([
    ['integral', ['text' => '3x^3'], 'una constante desaparece'],
    ['integral', ['text' => '9x^3 + C'], 'divide entre el exponente'],
    ['letter_formula', ['text' => 'L*P*0.5'], 'la reacción es la mitad'],
    ['matrix', ['cells' => [['5.5'], ['7']]], 'fila 2, columna 1'],
    ['satisfies', ['text' => 'e^(3x)'], 'y(0) = 2'],
    ['interval', ['text' => '(2, 4)'], 'se incluye'],
    ['split_quantity', ['value' => '33.3', 'unit' => 'm'], 'Revisa la unidad'],
    ['value_set', ['text' => '-1+3i'], 'Falta'],
    ['time_function', ['text' => '12 - 12e^(-t/2)', 'start' => 5, 'end' => 12, 'tau' => 2], 'el inicio'],
]);

it('avisa si una respuesta está mal escrita, sin gastar el intento', function (string $kind, array $response): void {
    $q = dealt($kind);
    expect(fn () => KindCatalog::get($kind)->read($q->prompt, $response))->toThrow(InvalidResponse::class);
})->with([
    ['matrix', ['cells' => [['hola'], ['1']]]], ['matrix', ['cells' => [['1', '2']]]], ['value_set', ['text' => '1/i']], ['value_set', ['text' => 'x + 2']],
    ['interval', ['text' => '2, 4']], ['interval', ['text' => '[5, 1]']], ['fold_box', ['cut' => 12]], ['tangent', ['x' => 'a']], ['trace_mark', ['marks' => ['0']]],
    ['trace_measure', ['from' => -1, 'to' => 2]], ['diagram_draw', ['levels' => [1]]], ['param_single', ['selected' => 'otro']], ['param_tf', ['value' => 1]],
    ['split_quantity', ['value' => '3', 'unit' => '']],
]);

it('no deja guardar lo que no se podría corregir', function (string $kind, array $over, string $field): void {
    rejects($kind, $over, $field);
})->with([
    ['tangent', ['slope' => 9, 'curve' => 'x'], 'slope'], ['tangent', ['slope' => 1, 'curve' => 'x'], 'slope'], ['tangent', ['curve' => 'x +'], 'curve'],
    ['fold_box', ['margin' => 4], 'margin'], ['param_single', ['wrong' => [['formula' => '4'], ['formula' => '2*2']]], 'wrong'],
    ['param_tf', ['condition' => 'a'], 'condition'], ['param_tf', ['statement' => 'Mide {z}'], 'statement'],
    ['param_tf', ['condition' => 'a > 100', 'variables' => [['name' => 'a', 'from' => 1, 'to' => 9, 'step' => 1]]], 'condition'],
    ['matrix', ['operation' => 'inverse', 'given' => [['cells' => [['1', '1'], ['1', '1']]]]], 'given'], ['matrix', ['operation' => 'add'], 'given'],
    ['matrix', ['given' => [['cells' => [['1'], ['1', '2']]], ['cells' => [['1']]]]], 'given.0.cells'], ['value_set', ['items' => ['1/i']], 'items.0'],
    ['interval', ['low' => '9'], 'high'], ['interval', ['low' => 'inf'], 'low'], ['diagram_draw', ['loads' => [['at' => 6, 'force' => 3]]], 'loads.0.at'],
    ['surface_3d', ['surface' => 'sqrt(-1 - x^2)'], 'surface'], ['time_function', ['end' => '0'], 'end'], ['time_function', ['tau' => '-1'], 'tau'],
    ['satisfies', ['expected' => 'e^(3*x)'], 'expected'], ['satisfies', ['constants' => ['x']], 'letters'], ['split_quantity', ['decimals' => 0, 'formula' => '0.1'], 'decimals'],
    ['integral', ['expected' => 'a*x^3 + C'], 'expected'],
]);

it('al guardar deriva la integral y revisa que los errores sean errores', function (string $kind, array $over): void {
    expect(fn () => built($kind, [...sampleContent($kind), ...$over]))->toThrow(FormulaError::class);
})->with([['integral', ['expected' => 'x^2']], ['letter_formula', ['wrong' => [['formula' => 'L*P/4', 'message' => 'Igual']]]]]);

it('lee números complejos e intervalos escritos de varias formas', function (): void {
    expect(ComplexText::one('3'))->toBe([3.0, 0.0])->and(ComplexText::one('-i'))->toBe([0.0, -1.0])->and(ComplexText::one('2 - 3i/2'))->toBe([2.0, -1.5])
        ->and(ComplexText::one('(1+2)*4 + 2*i'))->toBe([12.0, 2.0])->and(ComplexText::show([1.0, -1.0]))->toBe('1 - i')->and(ComplexText::show([0.0, 2.5]))->toBe('2.5i')
        ->and(IntervalText::show(IntervalText::read('4 > x >= -1/2')))->toBe('[-0.5, 4)')->and(IntervalText::show(IntervalText::read('|x| <= 2')))->toBe('[-2, 2]')
        ->and(IntervalText::show(IntervalText::read('x ≤ 3')))->toBe('(-∞, 3]')->and(IntervalText::show(IntervalText::read(']0; 1[')))->toBe('(0, 1)');
});
