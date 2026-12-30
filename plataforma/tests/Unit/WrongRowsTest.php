<?php

declare(strict_types=1);

use App\Modules\Questions\Application\Judge;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Validation\ValidationException;
use Random\Engine\Mt19937;
use Random\Randomizer;

/** Contenido con un error típico, la respuesta que cae en él, una equivocada sin declarar y la correcta. Con a = 3 en todas las versiones. */
function wrongRowCases(): array
{
    $say = fn (string ...$formulas): array => ['wrong' => array_map(fn (string $f, int $i): array => ['formula' => $f, 'message' => "RESERVADO $i: revisa."], $formulas, array_keys($formulas))];
    $amount = fn (string $value, string $unit = ''): array => ['value' => $value, 'unit' => $unit];
    $graph = ['start' => 0, 'end' => 12, 'tau' => 2];

    return [
        'quantity' => ['quantity', ['formula' => 'sqrt(12*a)', 'unit' => 'm', 'others' => [], 'tolerance' => 1, ...$say('5*a', '12*a', 'a')], $amount('0.036', 'km'), $amount('8', 'm'), $amount('6', 'm')],
        'split_quantity' => ['split_quantity', ['formula' => '100*a/9', ...$say('100*a', '9/a', '100/(9*a)')], $amount('3', 'MPa'), $amount('5', 'MPa'), $amount('33.3', 'MPa')],
        'symbolic' => ['symbolic', ['expected' => 'x^2 + a*x', 'positive' => false, 'constant' => false, ...$say('x^2 - a', 'x^2 + a')], ['text' => '3 + x*x'], ['text' => 'x'], ['text' => 'x(x+3)']],
        'symbolic con C' => ['symbolic', ['expected' => 'x^2', 'positive' => false, 'constant' => true, ...$say('x', '2*x')], ['text' => '2x + C'], ['text' => '7x + C'], ['text' => 'x^2 + C']],
        'symbolic ecuación' => ['symbolic', ['expected' => 'x = a', 'positive' => false, 'constant' => false, 'criterion' => 'equation', ...$say('x = 0', 'x = -a')], ['text' => 'x + 3 = 0'], ['text' => 'x = 8'], ['text' => '2x = 6']],
        'matrix' => ['matrix', [...$say('0; 0', '4 + mod(7, 4)/2; 2')], ['cells' => [['5.5'], ['2']]], ['cells' => [['1'], ['1']]], ['cells' => [['5.5'], ['1']]]],
        'value_set' => ['value_set', [...$say('1', '1 + a*i; 1 - a*i')], ['text' => '1 ± 3i'], ['text' => '5'], ['text' => '-1 ± 3i']],
        'interval' => ['interval', [...$say('[0, 1]', '(a - 1, a + 1]')], ['text' => '2 < x <= 4'], ['text' => '[7, 9]'], ['text' => '[2, 4)']],
        'time_function' => ['time_function', [...$say('4*a', '4*a*e^(-t/2)')], ['text' => '12e^(-t/2)', ...$graph], ['text' => 't', ...$graph], ['text' => '12 - 12e^(-t/2)', ...$graph]],
        'satisfies' => ['satisfies', [...$say('3*x', 'e^(3*x)')], ['text' => 'y = e^(2x) * e^x'], ['text' => 'x^2'], ['text' => '2e^(3x)']],
        'tangent' => ['tangent', [...$say('3', '0')], ['x' => 0.05], ['x' => 2.0], ['x' => 1.0]],
        'balance' => ['balance', [...sampleContent('balance'), ...$say('999', '998')], ['value' => 998], ['value' => 500], ['value' => 0]],
    ];
}

function wrongRowContent(string $kind, array $over): array
{
    return [...sampleContent($kind), ...(isset(sampleContent($kind)['variables']) ? ['variables' => [['name' => 'a', 'from' => 3, 'to' => 3, 'step' => 1]]] : []), ...$over];
}

function wrongRowSays(string $kind, array $content, array $raw, int $try = PHP_INT_MAX): array
{
    $q = dealt($kind, $content);

    return app(Judge::class)->check([...(array) $q, 'hint' => '', 'explanation' => 'LA GENERAL'], $raw, $try)['result'];
}

it('quien cae en un error típico recibe su mensaje; los demás, la explicación', function (string $kind, array $over, array $falls, array $other, array $right): void {
    $content = wrongRowContent($kind, $over);
    if ($kind === 'balance') {
        $right = ['value' => built($kind, $content)->secret['value']];
    }
    expect(wrongRowSays($kind, $content, $falls)['feedback'])->toContain('RESERVADO 1: revisa.')
        ->and(implode(wrongRowSays($kind, $content, $other)['feedback']))->not->toContain('RESERVADO')
        ->and(wrongRowSays($kind, $content, $other)['explanation'])->toBe('LA GENERAL');
    $good = wrongRowSays($kind, $content, $right);
    expect($good['state'])->toBe('CORRECT')->and($good['feedback'])->toBe([])->and($good['explanation'])->toBe('LA GENERAL');

    // Mientras puede volver a probar, el mensaje no sale; tampoco va con la pregunta
    $retry = wrongRowSays($kind, $content, $falls, 1);
    expect($retry['state'])->toBe('RETRY')->and(json_encode($retry))->not->toContain('RESERVADO');
    $q = dealt($kind, $content);
    expect(json_encode([$q->prompt, KindCatalog::get($kind)->present($q->prompt, $q->secret, new Randomizer(new Mt19937(3)))]))->not->toContain('RESERVADO');
})->with(wrongRowCases(...));

it('el formulario recupera los errores típicos, y sin ninguno la pregunta queda como siempre', function (string $kind, array $over): void {
    $content = wrongRowContent($kind, $over);
    $q = built($kind, $content);
    expect(KindCatalog::get($kind)->form($q->prompt, $q->secret, $q->feedback)['wrong'])->toEqual($over['wrong']);
    $without = built($kind, array_diff_key($content, ['wrong' => true]));
    expect(built($kind, [...$content, 'wrong' => []]))->toEqual($without)->and($without->feedback)->toBe([])->and($without->secret)->not->toHaveKey('errors');
})->with(wrongRowCases(...));

it('un error típico igual a la respuesta correcta se rechaza, aunque sea en una sola versión', function (string $kind, array $over, string $wrong, string $field = 'wrong.0.formula'): void {
    $content = [...sampleContent($kind), ...$over];
    $row = [['formula' => $wrong, 'message' => 'Igual']];
    match (true) {
        str_starts_with($field, 'stages') => $content['stages'][1]['wrong'] = $row,
        str_starts_with($field, 'parts') => $content['parts'][(int) $field[6]]['wrong'] = $row,
        default => $content['wrong'] = $row,
    };
    try {
        built($kind, $content);
    } catch (ValidationException $e) {
        expect(array_keys($e->errors()))->toBe(["content.$field"]);

        return;
    }
    test()->fail('Se guardó un error que es la respuesta correcta.');
})->with([
    // 2a y a² solo coinciden con a = 2
    ['quantity', ['variables' => [['name' => 'a', 'from' => 2, 'to' => 9, 'step' => 1]], 'formula' => '2*a'], 'a^2'],
    ['quantity', ['variables' => [], 'formula' => '100', 'tolerance' => 5], '103'],
    ['split_quantity', ['variables' => [], 'formula' => '10/3', 'decimals' => 1], '3.32'],
    ['matrix', [], '4 + a/2; 1'], ['matrix', [], '1, 2'],
    ['value_set', [], '-1 - a*i; -1 + a*i'], ['value_set', [], 'x'],
    ['interval', [], 'a - 1 <= x < a + 1'],
    ['time_function', [], '4*a*(1 - e^(-t/2))'], ['time_function', [], 'z*t'],
    ['satisfies', [], '2*e^(3*x)'],
    ['tangent', [], '1.1'], ['tangent', [], '40'],
    ['balance', [], '2.5'],
    ['symbolic', ['variables' => [], 'expected' => 'x = 2', 'criterion' => 'equation'], '3x = 6'],
    ['multi_part', [], '2*r1/1', 'parts.2.wrong.0.formula'],
    ['multi_part', [], 'q', 'parts.0.wrong.0.formula'],
]);

it('en una fórmula, el servicio también rechaza el error que vale lo mismo', function (): void {
    built('symbolic', [...sampleContent('symbolic'), 'variables' => [], 'expected' => '2*x', 'wrong' => [['formula' => 'x + x', 'message' => 'Igual']]]);
})->throws(FormulaError::class, 'vale lo mismo');

it('en un problema por etapas el mensaje sale en su etapa, también con un valor anterior errado', function (): void {
    $stage = fn (string $formula, array $wrong = []): array => ['text' => 'Etapa', 'formula' => $formula, 'unit' => '', 'others' => [], 'tolerance' => '', ...($wrong === [] ? [] : ['wrong' => $wrong])];
    $content = ['variables' => [['name' => 'a', 'from' => 3, 'to' => 9, 'step' => 1]], 'rules' => '', 'stages' => [$stage('2*a'), $stage('r1^2', [['formula' => 'r1*2', 'message' => 'Con {a}: elevar no es duplicar.']]), $stage('r2 + 1')]];
    $q = dealt('multi_stage', $content);
    $a = $q->secret['values']['a'];
    $ids = array_column($q->prompt['stages'], 'id');
    $say = fn (array $values, int $try = PHP_INT_MAX): array => wrongRowSays('multi_stage', $content, ['stages' => array_combine($ids, array_map(fn (float|int $v): array => ['value' => (string) $v, 'unit' => ''], $values))], $try);

    $result = $say([2 * $a, 4 * $a, 5]);
    expect($result['notes'])->toBe([$ids[1] => "Con $a: elevar no es duplicar."])->and(implode($result['feedback']))->toBe('Revisa las etapas 2 y 3.');
    // Trae mal la primera y además duplica
    expect($say([10, 20, 5])['notes'])->toBe([$ids[1] => "Con $a: elevar no es duplicar."]);
    expect($say([2 * $a, 7.77, 5]))->not->toHaveKey('notes')->and($say([2 * $a, 4 * $a ** 2, 4 * $a ** 2 + 1]))->not->toHaveKey('notes');
    expect(json_encode($say([2 * $a, 4 * $a, 5], 1)))->not->toContain('duplicar');
    expect(json_encode($q->prompt))->not->toContain('duplicar');
    $raw = built('multi_stage', $content);
    expect(KindCatalog::get('multi_stage')->form($raw->prompt, $raw->secret, $raw->feedback)['stages'][1]['wrong'])->toBe($content['stages'][1]['wrong']);
});

it('en un circuito el mensaje sale en su inciso', function (): void {
    $content = sampleContent('multi_part');
    $content['parts'][2]['wrong'] = [['formula' => 'r1/2', 'message' => 'Dividiste.']];
    $q = dealt('multi_part', $content);
    [$one, , $three] = array_column($q->prompt['parts'], 'id');
    $volts = $q->secret['answers'][0];
    $say = fn (float $first, float $third): array => wrongRowSays('multi_part', $content, ['parts' => [$one => ['value' => (string) round($first, 6), 'unit' => ''], $three => ['value' => (string) round($third, 6), 'unit' => '']]]);
    expect($say($volts, $volts / 2)['notes'])->toBe([$three => 'Dividiste.'])->and($say(10, 5)['notes'])->toBe([$three => 'Dividiste.'])
        ->and($say($volts, 2 * $volts))->not->toHaveKey('notes');
    $raw = built('multi_part', $content);
    expect(KindCatalog::get('multi_part')->form($raw->prompt, $raw->secret, $raw->feedback)['parts'][2]['wrong'])->toBe($content['parts'][2]['wrong']);
});

it('un mensaje con una variable que no existe se rechaza al guardar', function (): void {
    expect(fn () => built('quantity', [...sampleContent('quantity'), 'variables' => [['name' => 'a', 'from' => 3, 'to' => 9, 'step' => 1]], 'formula' => '3*a', 'wrong' => [['formula' => 'a', 'message' => 'Era {z}.']]]))->toThrow(ValidationException::class);
});
