<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\Equation;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\FormulaShape;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\LatexToLine;
use App\Modules\Questions\Domain\Variants;
use Illuminate\Validation\ValidationException;
use Random\Engine\Mt19937;
use Random\Randomizer;

/** La fracción que saca una respuesta, y lo que se le dice. Solo para tipos que no llaman al servicio. */
function marked(string $kind, array $content, array $response): array
{
    $built = KindCatalog::get($kind)->build($content, new Ids(7));
    // Ida y vuelta por la base: los números enteros vuelven sin decimales
    $secret = json_decode((string) json_encode($built->secret), true);
    ['secret' => $secret, 'prompt' => $prompt] = Variants::pick(['kind' => $kind, 'prompt' => ['stem' => '', ...$built->prompt], 'secret' => $secret, 'feedback' => [], 'hint' => '', 'explanation' => ''], 3);
    $read = KindCatalog::get($kind)->read($prompt, $response);
    $score = KindCatalog::get($kind)->grade($prompt, $secret, $read);

    return [(float) $score, $score < 1 && method_exists(KindCatalog::get($kind), 'explain') ? KindCatalog::get($kind)->explain($prompt, $secret, $read) : [], KindCatalog::get($kind)->solution($secret), KindCatalog::get($kind)->present($prompt, $secret, new Randomizer(new Mt19937(1)))];
}

const STILL = ['variables' => [], 'rules' => ''];

it('calcula las funciones de universidad', function (string $text, ?float $value): void {
    $got = Formula::parse($text, ['x'])->value(['x' => 2.5]);
    expect($value === null ? $got : round((float) $got, 6))->toBe($value === null ? null : round($value, 6));
})->with([
    ['sinh(1)', 1.175201], ['senh(1)', 1.175201], ['cosh(0)', 1], ['tanh(1)', 0.761594], ['asinh(sinh(2))', 2], ['acosh(cosh(2))', 2], ['atanh(tanh(0.5))', 0.5],
    ['acosh(0.5)', null], ['atanh(1)', null], ['atanh(-2)', null],
    ['floor(-2.5)', -3], ['ceil(x)', 3], ['floor(0.3/0.1)', 3], ['mod(7,3)', 1], ['mod(-1, 5)', 4], ['mod(5, 0)', null], ['mod(7.5, 2)', 1.5],
    ['factorial(5)', 120], ['factorial(0)', 1], ['factorial(2.5)', null], ['factorial(171)', null], ['factorial(-1)', null],
    ['comb(5,2)', 10], ['comb(40, 20)', 137846528820], ['comb(3, 5)', 0], ['comb(1001, 2)', null], ['2comb(4,2) + 1', 13], ['comb(mod(7,4), floor(1,5))', 3], ['2xsinh(0)', 0],
]);

it('un nombre de función suelto sigue siendo un producto de letras, y la coma decimal sigue valiendo', function (): void {
    expect(Formula::parse('mod')->letters())->toBe(['m', 'o', 'd'])->and(Formula::parse('2,5')->value([]))->toBe(2.5)
        ->and(Formula::parse('2i')->letters())->toBe(['i']);
    foreach (['mod(5)', 'mod(5;2)', '2,5,3', 'factorial', 'comb(1,2,3)', 'sinh(1,2,3)'] as $bad) {
        expect(fn () => Formula::parse($bad, ['x']))->toThrow(FormulaError::class);
    }
});

it('calcula con números complejos solo cuando la pregunta lo pide', function (string $text, ?array $value): void {
    $got = Formula::parse($text, ['x'], imaginary: true)->complex(['x' => 2.0]);
    expect($got === null ? null : array_map(fn (float $v): float => round($v, 6) + 0.0, $got))->toBe($value === null ? null : array_map(floatval(...), $value));
})->with([
    ['(1+i)^2', [0, 2]], ['(1+i)(1+i) - 1*2i', [0, 0]], ['1/(1+i)', [0.5, -0.5]], ['3 + 4j', [3, 4]], ['abs(3+4i)', [5, 0]], ['sqrt(-4)', [0, 2]], ['ln(-1)', [0, 3.141593]],
    ['e^(i*pi)', [-1, 0]], ['exp(i*pi/2)', [0, 1]], ['i^i', [0.20788, 0]], ['sin(i)', [0, 1.175201]], ['cos(i)', [1.543081, 0]], ['asin(2)', [1.570796, -1.316958]], ['acosh(0.5)', [0, 1.047198]],
    ['tan(x)', [-2.18504, 0]], ['ln(0)', null], ['1/(1+i^2)', null], ['floor(2.5)', [2, 0]], ['floor(i)', null], ['x^(1/2)', [1.414214, 0]],
]);

it('los reales no cambian: ln(-1) sigue sin estar definido', function (): void {
    expect(Formula::parse('ln(-1)')->value([]))->toBeNull()->and(Formula::parse('sqrt(-4)')->value([]))->toBeNull()
        ->and(fn () => Formula::parse('1 + 2i', []))->toThrow(FormulaError::class);
    // Sobre los reales, las dos cuentas dan lo mismo
    foreach (['2x^3 - x/7', 'sin(x)^2', 'exp(-x)', 'x^0.3', 'log(x)', 'cosh(x) - tanh(x)', 'atan(x)', 'acos(x/9)'] as $text) {
        expect(Formula::parse($text, ['x'], true)->complex(['x' => 1.7])[0])->toEqualWithDelta(Formula::parse($text, ['x'])->value(['x' => 1.7]), 1e-12);
    }
});

it('distingue la forma, no los espacios ni el orden', function (string $a, string $b, bool $same): void {
    $shape = fn (string $t): FormulaShape => FormulaShape::of($t, ['x', 'y']);
    expect($shape($a)->isLike($shape($b)))->toBe($same);
})->with([
    ['1/2', '2/4', false], ['1/2', '0.5', false], ['1/2', '(1)/(2)', true], ['(x+1)(x-1)', '(x-1)·(x+1)', true], ['(x+1)*(x-1)', 'x^2-1', false], ['x^2 - 1', '-1 + x²', true],
    ['2(x+1)', '2x+2', false], ['x+(y+1)', '1+x+y', true], ['x-(y+1)', 'x-y-1', false], ['x/2', '1/2 x', true], ['-x/2', '-(x/2)', true], ['-1/2', '1/(-2)', true], ['2*3', '6', false],
    ['x*x', 'x^2', false], ['e^x', 'exp(x)', true], ['sen(x)', 'sin(x)', true], ['sqrt(2)/2', '1/sqrt(2)', false], ['x/y/2', 'x/(2y)', true], ['x/(y/2)', '2x/y', false],
    ['x^(1/2)', 'sqrt(x)', false], ['((x))', 'x', true], ['x+x', '2x', false], ['x^2^3', '(x^2)^3', false], ['comb(4, 2)', 'comb(2,4)', false], ['x+0', 'x', false],
]);

it('los números del docente entran ya calculados en la forma que se pide', function (string $expected, array $values, string $text, bool $same = true): void {
    $mine = FormulaShape::of($expected, ['x'], $values);
    expect($mine->isLike(FormulaShape::of($text, ['x'])))->toBe($same)
        // Lo que se le muestra al cerrar tiene esa misma forma
        ->and(FormulaShape::of($mine->text(), ['x'])->isLike($mine))->toBeTrue();
})->with([
    ['x^2 + 2*a*x', ['a' => 3], 'x^2 + 6x'], ['x + a', ['a' => -3], 'x - 3'], ['a*x + b', ['a' => 1, 'b' => 0], 'x'], ['a/b', ['a' => 2, 'b' => 4], '1/2'], ['a/b', ['a' => 2, 'b' => 4], '2/4', false],
    ['(x+a)(x-a)', ['a' => 5], '(x-5)(x+5)'], ['(x+a)(x-a)', ['a' => 5], 'x^2-25', false], ['a^2 - x', ['a' => 4], '16 - x'], ['x^a', ['a' => 1], 'x'], ['sqrt(a)', ['a' => 16], '4'], ['sqrt(a)', ['a' => 5], 'sqrt(5)'],
    ['a*sqrt(b)/c', ['a' => 6, 'b' => 2, 'c' => 4], '3sqrt(2)/2'], ['-(x+a)', ['a' => 2], '-(x+2)'], ['a*x', ['a' => 0.5], '0.5x'], ['(x+a)^2', ['a' => 3], '(x+3)²'], ['x/(a*2)', ['a' => 3], 'x/6'],
]);

it('dos ecuaciones son la misma si tienen las mismas soluciones', function (string $a, string $b, bool $same, array $letters = ['x']): void {
    [$x, $y] = [Equation::read($a, $letters), Equation::read($b, $letters)];
    expect($x->hasSolutions($letters, false))->toBeTrue()->and($x->isLike($y, $letters, false))->toBe($same);
})->with([
    ['x + 1 = 0', '2x + 2 = 0', true], ['x + 1 = 0', 'x = -1', true], ['x + 1 = 0', 'x = 1', false], ['x^2 = 4', '(x-2)(x+2) = 0', true], ['x^2 = 4', 'x = 2', false], ['x = 2', 'x^2 = 4', false],
    ['3x = 1', 'x = 1/3', true], ['x^2 - 2x + 1 = 0', 'x = 1', true], ['x = 5', '0 = 0', false], ['x = 5', '1/(x-5) = 0', false], ['x = 0', 'x^2 = 5x', false], ['e^x = 5', 'x = ln(5)', true],
    ['x = 250', '2x - 500 = 0', true],
    ['y = 2x + 3', '2x - y + 3 = 0', true, ['x', 'y']], ['y = 2x + 3', 'y = 2x - 3', false, ['x', 'y']], ['P*V = n*T', 'P = n*T/V', true, ['P', 'V', 'n', 'T']], ['x^2 + y^2 = 1', '2x^2 = 2 - 2y^2', true, ['x', 'y']],
]);

it('pregunta por una ecuación sin llamar al servicio', function (): void {
    $content = [...STILL, 'variables' => [['name' => 'a', 'from' => 2, 'to' => 9, 'step' => 1]], 'expected' => 'y = a*x + 1', 'positive' => false, 'constant' => false, 'criterion' => 'equation'];
    $kind = KindCatalog::get('symbolic');
    $built = $kind->build($content, new Ids(7));
    expect($kind->toPrepare($built->secret))->toBe([])->and($kind->form($built->prompt, $built->secret, []))->toEqual($content)->and($built->prompt['letters'])->toBe(['y', 'x']);
    $secret = [...$built->secret, ...$built->secret['variants'][0]];
    $a = Formula::show($secret['values']['a']);
    $judge = fn (string $text): float => $kind->grade($built->prompt, $secret, $kind->checked((array) $kind->read($built->prompt, ['text' => $text]), []));
    expect($judge("{$a}x - y = -1"))->toBe(1.0)->and($judge("\\(2y=2\\cdot {$a}x+2\\)"))->toBe(1.0)->and($judge("y = {$a}x"))->toBe(0.0)
        ->and($kind->solution($secret))->toBe(['formula' => "y = $a*x + 1"])
        ->and(fn () => $kind->read($built->prompt, ['text' => 'x + 1']))->toThrow(InvalidResponse::class, 'signo');
    foreach ([['expected' => 'x + 1'], ['expected' => 'x^2 = -a'], ['expected' => 'x = x'], ['constant' => true], ['complex' => true], ['expected' => 'a = 2']] as $bad) {
        expect(fn () => $kind->build([...$content, ...$bad], new Ids(7)))->toThrow(ValidationException::class);
    }
});

it('en una lista, el orden y las repeticiones cuentan solo si el docente lo dice', function (array $over, string $text, float $score, string $says = ''): void {
    [$got, $feedback] = marked('value_set', [...STILL, 'items' => ['2', '2', '3'], ...$over], ['text' => $text]);
    expect($got)->toEqualWithDelta($score, 1e-9)->and($says === '' || str_contains(implode($feedback), $says))->toBeTrue();
})->with([
    'factores primos' => [['repeats' => true], '3; 2; 2', 1], 'le falta uno' => [['repeats' => true], '2; 3', 2 / 3], 'raíces, repetidas o no' => [['repeats' => false], '3; 2', 1],
    'repetir no resta' => [['repeats' => false, 'items' => ['2', '3']], '2; 2; 3', 1], 'una pregunta de antes' => [['items' => ['2', '3']], '2; 2; 3', 0.5],
    'pasos en orden' => [['ordered' => true, 'items' => ['3', '1', '2']], '3; 1; 2', 1], 'pasos cambiados' => [['ordered' => true, 'items' => ['3', '1', '2']], '1; 3; 2', 1 / 3, 'orden'], 'raíces en otro orden' => [['items' => ['3', '1', '2']], '1; 3; 2', 1],
]);

it('avisa al alumno del orden y las repeticiones, y de nada más', function (): void {
    expect(marked('value_set', [...STILL, 'items' => ['7', '8'], 'ordered' => true, 'repeats' => false], ['text' => '7;8'])[3])->toBe(['ordered' => true])
        ->and(marked('value_set', [...STILL, 'items' => ['7', '8']], ['text' => '7;8'])[3])->toBe([]);
});

it('el margen en porcentaje sirve igual para 3.14 que para 1 250 000', function (string $value, string $near, string $far): void {
    $numeric = fn (string $given): float => marked('numeric', ['value' => $value, 'tolerance' => '0.1', 'tolerance_type' => 'percent'], ['value' => $given])[0];
    $quantity = fn (string $given): float => marked('quantity', [...STILL, 'formula' => $value, 'unit' => '', 'others' => [], 'tolerance' => 0.1], ['value' => $given])[0];
    expect($numeric($near))->toBe(1.0)->and($numeric($far))->toBe(0.0)->and($quantity($near))->toBe(1.0)->and($quantity($far))->toBe(0.0);
})->with([['3.14', '3.143', '3.144'], ['1250000', '1251200', '1251300']]);

it('el margen en cantidad va en la unidad del docente', function (): void {
    $content = [...STILL, 'formula' => '20', 'unit' => 'm', 'others' => [], 'tolerance' => 60, 'tolerance_type' => 'absolute'];
    $score = fn (array $over, array $given): float => marked('quantity', [...$content, ...$over], $given)[0];
    expect($score([], ['value' => '79', 'unit' => 'm']))->toBe(1.0)->and($score([], ['value' => '0.0801', 'unit' => 'km']))->toBe(0.0)->and($score(['tolerance' => 0.5], ['value' => '2050', 'unit' => 'cm']))->toBe(1.0)
        // Más de 50 solo tiene sentido como cantidad
        ->and(fn () => $score(['tolerance_type' => 'percent'], ['value' => '1', 'unit' => 'm']))->toThrow(ValidationException::class)
        ->and(marked('numeric', ['value' => '10', 'tolerance' => '0.1'], ['value' => '10.1'])[0])->toBe(1.0)->and(marked('numeric', ['value' => '10', 'tolerance' => '1 %', 'tolerance_type' => 'percent'], ['value' => '10.1'])[0])->toBe(1.0);
    $split = [...STILL, 'formula' => '100/3', 'unit' => 'MPa', 'others' => ['kPa'], 'decimals' => 1];
    expect(marked('split_quantity', $split, ['value' => '33', 'unit' => 'MPa'])[0])->toBe(0.5)
        ->and(marked('split_quantity', [...$split, 'tolerance' => 2], ['value' => '33', 'unit' => 'MPa'])[0])->toBe(1.0)
        ->and(marked('split_quantity', [...$split, 'tolerance' => 0.4, 'tolerance_type' => 'absolute'], ['value' => '33000', 'unit' => 'kPa'])[0])->toBe(1.0);
});

it('resuelve lo de un curso de Álgebra Lineal', function (string $operation, array $cells, array $response, float $score = 1.0, array $over = []): void {
    expect(marked('matrix', [...STILL, 'operation' => $operation, 'given' => [['cells' => $cells]], 'result' => [], ...$over], ['cells' => $response])[0])->toEqualWithDelta($score, 1e-9);
})->with([
    'determinante' => ['determinant', [['1', '2'], ['3', '4']], [['-2']]],
    'determinante de 6 por 6' => ['determinant', array_map(fn (int $r): array => array_map(fn (int $c): string => $r === $c ? '2' : ($c > $r ? '7' : '0'), range(0, 5)), range(0, 5)), [['64']]],
    'determinante con filas cambiadas' => ['determinant', [['0', '1'], ['1', '0']], [['-1']]],
    'rango' => ['rank', [['1', '2', '3'], ['2', '4', '6'], ['1', '0', '1']], [['2']]],
    'rango cero' => ['rank', [['0', '0']], [['0']]],
    'sistema de 4 por 4, matriz aumentada de 4 por 5' => ['solve', [['1', '1', '1', '1', '10'], ['1', '-1', '0', '0', '-1'], ['0', '0', '1', '-1', '-1'], ['2', '0', '0', '1', '6']], [['1'], ['2'], ['3'], ['4']]],
    'sistema con una ecuación de más' => ['solve', [['1', '1', '3'], ['1', '-1', '1'], ['2', '2', '6']], [['2'], ['1']]],
    'sistema a medias' => ['solve', [['2', '0', '1'], ['0', '1', '5']], [['1/2'], ['4']], 0.5],
    'escalonada reducida' => ['rref', [['1', '2', '3'], ['2', '4', '7']], [['1', '2', '0'], ['0', '0', '1']]],
    // Ejercicio 33: (1+i, 2i) y (1, 1+i) dependen uno del otro sobre los complejos…
    'dependientes sobre C' => ['determinant', [['1+i', '2i'], ['1', '1+i']], [['0']], 1.0, ['complex' => true]],
    'rango sobre C' => ['rank', [['1+i', '2i'], ['1', '1+i']], [['1']], 1.0, ['complex' => true]],
    // …y no sobre los reales: allí cada vector son cuatro números
    'independientes sobre R' => ['rank', [['1', '1', '0', '2'], ['1', '0', '1', '1']], [['2']]],
    'determinante complejo' => ['determinant', [['i', '1'], ['2', '3-i']], [['-1 + 3i']], 1.0, ['complex' => true]],
    'solo una de las dos partes' => ['determinant', [['i', '1'], ['2', '3-i']], [['-1 - 3i']], 0.0, ['complex' => true]],
    // Ejercicio 25: ¿(1, 2, 3) sale de (i, 1, 1) y (1, 2+3i, 4)? El rango de los tres es 3: no sale
    'combinación lineal' => ['rank', [['i', '1', '1'], ['1', '2+3i', '4'], ['1', '2', '3']], [['3']], 1.0, ['complex' => true]],
    'inversa compleja' => ['inverse', [['i', '0'], ['0', '1+i']], [['-i', '0'], ['0', '1/2 - 1/2i']], 1.0, ['complex' => true]],
]);

it('avisa si con esa matriz no hay una sola respuesta', function (string $operation, array $cells, string $why, array $over = []): void {
    expect(fn () => marked('matrix', [...STILL, 'operation' => $operation, 'given' => [['cells' => $cells]], 'result' => [], ...$over], ['cells' => []]))->toThrow(ValidationException::class, $why);
})->with([
    ['solve', [['1', '1', '1'], ['1', '1', '2']], 'no tiene solución'], ['solve', [['1', '1', '1'], ['2', '2', '2']], 'infinitas'], ['solve', [['1']], 'aumentada'], ['determinant', [['1', '2']], 'cuadrada'],
    ['rank', array_fill(0, 7, ['1']), 'Revisa'], ['determinant', [['i']], 'No se admite'],
    ['determinant', [['i']], 'unidad imaginaria', ['complex' => true, 'variables' => [['name' => 'i', 'from' => 1, 'to' => 2, 'step' => 1]]]],
]);

it('el editor visual escribe las funciones nuevas', function (string $latex, string $line): void {
    expect(LatexToLine::sentence($latex))->toBe($line);
})->with([
    ['\sinh\left(x\right)', 'sinh((x))'], ['\operatorname{senh}\left(x\right)', 'sinh((x))'], ['\operatorname{asinh}\left(2x\right)', 'asinh((2*x))'], ['\left\lfloor x+1\right\rfloor', 'floor(x+1)'], ['\lceil x\rceil', 'ceil(x)'],
    ['n!', 'factorial(n)'], ['\frac{\left(n+1\right)!}{n!}', '((factorial((n+1)))/(factorial(n)))'], ['\binom{n}{2}', 'comb(n, 2)'], ['\operatorname{mod}\left(7,3\right)', 'mod(7, 3)'], ['2{,}5x', '2.5*x'], ['i', 'i'],
]);
