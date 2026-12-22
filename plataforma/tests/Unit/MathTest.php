<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\KindCatalog;
use App\Modules\Questions\Domain\Units;
use App\Modules\Questions\Domain\Variants;

it('calcula fórmulas como se escriben en clase', function (string $text, ?float $value): void {
    expect(Formula::parse($text, ['a', 'b', 'x', 'r1'])->value(['a' => 3.0, 'b' => -2.0, 'x' => 0.5, 'r1' => 10.0]))->toEqualWithDelta($value, 1e-9);
})->with([
    ['2a + b', 4], ['2(a+1)^2', 32], ['-a^2', -9], ['2^3^2', 512], ['a/2b', -3], ['3ab', -18], ['sqrt(a+1)', 2], ['sen(pi/6)', 0.5], ['ln(e)', 1],
    ['log(100)', 2], ['0,5a', 1.5], ['a²', 9], ['2·a÷3', 2], ['r1*2', 20], ['2^-1', 0.5], ['abs(b)', 2], ['1/(a-3)', null], ['sqrt(b)', null], ['0^(-1)', null], ['4 a', 12],
]);

it('no entiende lo que no es una fórmula', function (string $text): void {
    expect(fn () => Formula::parse($text, ['a']))->toThrow(FormulaError::class);
})->with(['', ' ', 'system("ls")', 'a;a', '2+', '(a', 'a)', 'z', 'sin a', '2 ** ** 3', '$a', str_repeat('(', 40).'a'.str_repeat(')', 40), str_repeat('a+', 150).'a', '9'.str_repeat('^9', 60)]);

it('reconoce unidades y convierte entre las que miden lo mismo', function (): void {
    expect(Units::convert(72, 'km/h', 'm/s'))->toEqualWithDelta(20, 1e-9)
        ->and(Units::convert(1, 'kN*m', 'J'))->toEqualWithDelta(1000, 1e-9)
        ->and(Units::convert(4.7, 'kohm', 'Ω'))->toEqualWithDelta(4700, 1e-9)
        ->and(Units::convert(1, 'atm', 'mmHg'))->toEqualWithDelta(760, 0.001)
        ->and(Units::same('m/s²', 'm s^-2'))->toBeTrue()->and(Units::same('J', 'N·m'))->toBeTrue()->and(Units::same('kg·m/s^2', 'N'))->toBeTrue()
        ->and(Units::same('m', 's'))->toBeFalse()->and(Units::same('°C', 'K'))->toBeFalse()->and(Units::same('m^2', 'm'))->toBeFalse();
    foreach (['', 'frijol', 'm//s', '5m', 'm^', '(m', 'kmin'] as $bad) {
        expect(Units::read($bad))->toBeNull();
    }
});

it('la misma semilla da la misma variante, y semillas distintas dan números distintos', function (): void {
    $content = ['variables' => [['name' => 'a', 'from' => 1, 'to' => 9, 'step' => 0.5], ['name' => 'b', 'from' => -5, 'to' => 5, 'step' => 1]], 'rules' => 'b > a; b != 4', 'formula' => 'a*b', 'unit' => 'm'];
    $built = KindCatalog::get('quantity')->build($content, new Ids(5));
    expect(count($built->secret['variants']))->toBeLessThanOrEqual(Variants::MAX)->toBeGreaterThan(5);

    $version = ['kind' => 'quantity', 'prompt' => ['stem' => 'Mide {a} por {b}', ...$built->prompt], 'secret' => $built->secret, 'feedback' => [], 'hint' => 'Es {a*b}', 'explanation' => 'Da `{a}*{b}`'];
    $stems = [];
    foreach (range(1, 200) as $seed) {
        $mine = Variants::pick($version, $seed);
        ['a' => $a, 'b' => $b] = $mine['secret']['values'];
        expect(Variants::pick($version, $seed))->toBe($mine)->and($b)->toBeGreaterThan($a)->and($b)->not->toBe(4.0)
            ->and($mine['secret']['answer'])->toEqualWithDelta($a * $b, 1e-9)
            ->and($mine['prompt']['stem'])->toBe('Mide '.Formula::show($a).' por '.Formula::show($b))->and($mine['hint'])->toBe('Es '.Formula::show($a * $b));
        $stems[] = $mine['prompt']['stem'];
    }
    expect(count(array_unique($stems)))->toBe(count($built->secret['variants']));
});

it('una fórmula con un valor negativo o con uno se escribe bien', function (string $text, float $a, string $shown): void {
    expect(Variants::fill($text, ['a' => $a]))->toBe($shown);
})->with([
    ['Resuelve `2x + {a} = 0`', -3.0, 'Resuelve `2x - 3 = 0`'], ['`5 - {a}`', -3.0, '`5 + 3`'], ['`{a}^2`', -3.0, '`(-3)^2`'], ['`2*{a}`', -3.0, '`2*(-3)`'],
    ['`{a}x^2 + 1`', 1.0, '`x^2 + 1`'], ['`{a}1`', 1.0, '`11`'], ['Son {a} km + -2', 0.1, 'Son 0.1 km + -2'], ['{a/3}', 1.0, '0.333333'], ['{1000000*a}', 1.0, '1000000'],
]);

it('sin variables, las llaves son solo llaves', function (): void {
    expect(Variants::problem('El conjunto {1, 2}', [[]]))->toBeNull()
        ->and(Variants::problem('El conjunto {1, 2}', [['a' => 1.0]]))->not->toBeNull()
        ->and(Variants::problem('{1/a}', [['a' => 1.0], ['a' => 0.0]]))->toContain('no se puede calcular');
});
