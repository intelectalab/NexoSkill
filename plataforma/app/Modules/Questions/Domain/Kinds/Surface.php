<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Superficie en 3D: el alumno la gira y elige. Le llega el dibujo, no la ecuación. */
final class Surface implements Kind
{
    use OneCorrect {
        present as private presentOptions;
    }

    private const int SIDE = 21;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, ['surface' => ['required', 'string', 'max:200'], 'size' => ['required', 'integer', 'between:1,10']],
            ['surface.*' => 'Escribe la superficie con x e y, como x^2 - y^2.', 'size.*' => 'De 1 a 10.']);
        try {
            $formula = Formula::parse((string) preg_replace('/^\s*(?:z|f\(x,\s*y\))\s*=/', '', $clean['surface']), ['x', 'y']);
        } catch (FormulaError $e) {
            self::fail('surface', $e->getMessage().' Escríbela con x e y, como x^2 - y^2.');
        }
        $at = fn (int $i): float => $clean['size'] * (2 * $i / (self::SIDE - 1) - 1);
        $places = range(0, self::SIDE - 1);
        $heights = array_map(fn (int $r): array => array_map(function (int $c) use ($formula, $at, $r): ?float {
            $z = $formula->value(['x' => $at($c), 'y' => $at($r)]);

            return $z === null || abs($z) > 1e6 ? null : round($z, 4);
        }, $places), $places);
        $drawn = array_sum(array_map(fn (array $row): int => count(array_filter($row, fn (?float $z): bool => $z !== null)), $heights));
        if ($drawn < self::SIDE ** 2 / 4) {
            self::fail('surface', 'Casi no se puede dibujar: no está definida en ese espacio.');
        }
        [$options, $correct, $feedback] = self::readOne($content, $ids);

        return new Built(['options' => $options, 'heights' => $heights], ['correct' => $correct, 'surface' => trim($clean['surface']), 'size' => (int) $clean['size']], $feedback);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['surface' => $secret['surface'], 'size' => $secret['size'], ...self::optionsForm($prompt, [$secret['correct']], $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['heights' => $prompt['heights'], ...$this->presentOptions($prompt, $secret, $random)];
    }

    public function solution(array $secret): array
    {
        return ['selected' => $secret['correct']];
    }
}
