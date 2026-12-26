<?php

declare(strict_types=1);

use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\Variants;

function withValues(string $text, array $values): string
{
    return FormulaText::map($text, fn (string $t): string => Variants::fill($t, $values), fn (string $name): string => Variants::fill("{{$name}}", $values));
}

it('dentro de una fórmula las llaves son de LaTeX y fuera son variables', function (): void {
    expect(withValues('Con P = {P}: \(M=\frac{PL}{4}=\frac{\var{P}\cdot\var{L}}{4}\)', ['P' => 20.0, 'L' => 6.0]))
        ->toBe('Con P = 20: \(M=\frac{PL}{4}=\frac{{20}\cdot{6}}{4}\)');
});

it('un negativo lleva paréntesis y una cuenta da su resultado', function (): void {
    expect(withValues('\(\var{a}^2+\var{a*b}\)', ['a' => -3.0, 'b' => 2.0]))->toBe('\(\left(-3\right)^2+\left(-6\right)\)');
});

it('un texto sin fórmulas visuales queda como siempre', function (): void {
    expect(withValues('Resuelve `{a}x = 4` con {a}', ['a' => 2.0]))->toBe(Variants::fill('Resuelve `{a}x = 4` con {a}', ['a' => 2.0]));
});

it('rechaza lo que no está en la lista', function (string $latex): void {
    expect(FormulaText::problem("Mira \\($latex\\)"))->not->toBeNull();
})->with(['\href{javascript:alert(1)}{x}', '\includegraphics{x}', '\input{x}', '\def\a{b}', '\begin{document}\end{document}', '\class{x}{y}']);

it('acepta las de ingeniería', function (string $latex): void {
    expect(FormulaText::problem("Mira \\($latex\\)"))->toBeNull();
})->with(['\frac{PL}{4}', '\int_0^{L} w(x)\,dx', '\begin{pmatrix}1&2\\\\3&4\end{pmatrix}', '\sum_{n=1}^{\infty}\frac{1}{n^2}', '\vec{F}=m\vec{a}', '30\,\mathrm{kN}\cdot\mathrm{m}']);
