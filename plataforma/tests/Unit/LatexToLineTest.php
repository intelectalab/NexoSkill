<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\LatexToLine;

/** Se comprueba el valor, no cómo quedó escrita. */
it('pasa LaTeX a la escritura en línea sin cambiar su valor', function (string $latex, array $values, float $expected): void {
    $line = LatexToLine::convert($latex);
    expect($line)->not->toBeNull()->and(Formula::parse((string) $line, array_keys($values))->value($values))->toEqualWithDelta($expected, 1e-9);
})->with([
    ['\frac{PL}{4}', ['P' => 20.0, 'L' => 6.0], 30.0],
    ['\dfrac{wL^2}{8}', ['w' => 4.0, 'L' => 3.0], 4.5],
    ['\frac12 mv^2', ['m' => 3.0, 'v' => 2.0], 6.0],
    ['P\cdot L\div 4', ['P' => 20.0, 'L' => 6.0], 30.0],
    ['2x^{3}-3x+1', ['x' => 2.0], 11.0],
    ['-x^2', ['x' => 3.0], -9.0],
    ['(-x)^2', ['x' => 3.0], 9.0],
    ['\sqrt{a^2+b^2}', ['a' => 3.0, 'b' => 4.0], 5.0],
    ['\sqrt[3]{x}', ['x' => 27.0], 3.0],
    ['\left(x+1\right)^{2}', ['x' => 2.0], 9.0],
    ['\sin 2x', ['x' => 1.0], sin(2.0)],
    ['\sin\left(2x\right)+1', ['x' => 1.0], sin(2.0) + 1],
    ['\sin^2 x+\cos^2 x', ['x' => 0.7], 1.0],
    ['\operatorname{sen} x', ['x' => 1.0], sin(1.0)],
    ['2\pi r', ['r' => 1.0], 2 * M_PI],
    ['12{,}5+0.5', [], 13.0],
    ['3,5x', ['x' => 2.0], 7.0],
    ['\left|x-5\right|', ['x' => 2.0], 3.0],
    ['R_1+R_{2}', ['R1' => 2.0, 'R2' => 3.0], 5.0],
    ['\frac{\frac{a}{b}}{c}', ['a' => 12.0, 'b' => 3.0, 'c' => 2.0], 2.0],
    ['a\cdot -b', ['a' => 2.0, 'b' => 3.0], -6.0],
    ['e^{2x}', ['x' => 0.5], M_E],
    ['x\,\cdot\;y', ['x' => 2.0, 'y' => 5.0], 10.0],
    ['\frac{a}{b}c', ['a' => 6.0, 'b' => 3.0, 'c' => 5.0], 10.0],
]);

it('da null si no se puede calcular o está a medias', function (string $latex): void {
    expect(LatexToLine::convert($latex))->toBeNull();
})->with(['', '\frac{1', '\int_0^1 x\,dx', '\sum_{n=1}^{5} n', '\begin{pmatrix}1&2\end{pmatrix}', 'R_{AB}', '\sin^{-1} x', '\log_2 x', '\href{javascript:alert(1)}{x}',
    '\input{/etc/passwd}', 'x=2', 'x+', '\sqrt[3{x}', str_repeat('(', 200).'x'.str_repeat(')', 200), str_repeat('x+', 2000).'x']);
