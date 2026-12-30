<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Explains;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/** Recta tangente: llevar el punto hasta donde la curva tiene la pendiente que se pide. */
final class Tangent implements Explains, Kind
{
    use Common;
    use Formulas;
    use WrongRows;

    private const int POINTS = 401;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'curve' => ['required', 'string', 'max:200'],
            'size' => ['required', 'integer', 'in:5,10'],
            'slope' => ['required', 'numeric', 'between:-20,20'],
            'margin' => ['required', 'numeric', 'between:0.05,1'],
            'show_slope' => ['boolean'],
            ...self::WRONG_RULES,
        ], [...self::WRONG_MESSAGES, 'curve.*' => 'Escribe la curva con x, como x^3/3 - x.', 'size.*' => 'Elige hasta dónde llegan los ejes.', 'slope.*' => 'De -20 a 20.', 'margin.*' => 'De 0.05 a 1.']);
        $size = (int) $clean['size'];
        try {
            $curve = Formula::parse((string) preg_replace('/^\s*(?:y|f\(x\))\s*=/', '', $clean['curve']), ['x']);
        } catch (FormulaError $e) {
            self::fail('curve', $e->getMessage().' Escribe la curva con x, como x^3/3 - x.');
        }
        $heights = array_map(fn (int $i): ?float => $curve->value(['x' => -$size + 2 * $size * $i / (self::POINTS - 1)]), range(0, self::POINTS - 1));
        $places = self::places($curve, $size, (float) $clean['slope']);
        if ($places === []) {
            self::fail('slope', 'La curva no tiene esa pendiente en ningún punto del cuadro.');
        }
        if (count($places) > 6) {
            self::fail('slope', 'La curva tiene esa pendiente en demasiados puntos.');
        }
        [$errors, $messages] = self::wrongRows($clean, [[]]);
        self::keepWrong($errors, [], [[]], fn (float $x): bool => array_any($places, fn (float $p): bool => abs($p - $x) <= (float) $clean['margin'] + 1e-9));
        foreach ($errors['errors'] ?? [] as $i => $text) {
            if (abs(self::wrongValue($text, []) ?? INF) > $size) {
                self::fail("wrong.$i.formula", "Escribe el valor de x donde se equivoca, de -$size a $size.");
            }
        }

        return new Built(
            // Lo que se sale del cuadro se corta un poco más afuera
            ['size' => $size, 'show_slope' => (bool) ($clean['show_slope'] ?? false), 'heights' => array_map(fn (?float $y): ?float => $y === null ? null : round(max(-3 * $size, min(3 * $size, $y)), 4), $heights)],
            ['curve' => trim($clean['curve']), 'slope' => (float) $clean['slope'], 'margin' => round((float) $clean['margin'], 2), 'places' => $places, ...$errors], $messages);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['curve' => $secret['curve'], 'size' => $prompt['size'], 'slope' => $secret['slope'], 'margin' => $secret['margin'], 'show_slope' => $prompt['show_slope'], ...self::wrongForm($secret, $feedback)];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['size' => $prompt['size'], 'show_slope' => $prompt['show_slope'], 'heights' => $prompt['heights']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $x = $response['x'] ?? null;
        if ($x === null) {
            return null;
        }

        return (is_int($x) || is_float($x)) && abs($x) <= $prompt['size'] ? ['x' => (float) $x] : throw InvalidResponse::foreign();
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        return self::isAt($secret['places'], $secret, $response) ? 1 : 0;
    }

    /**
     * @param  list<float>  $places
     * @param  array<string, mixed>  $secret
     * @param  array<string, mixed>  $response
     */
    private static function isAt(array $places, array $secret, array $response): bool
    {
        return array_any($places, fn (float $x): bool => abs($x - $response['x']) <= $secret['margin'] + 1e-9);
    }

    public function mistakes(array $secret, array $response): array
    {
        return self::isAt($secret['places'], $secret, $response) ? [] : self::firstWrong($secret, fn (string $text): bool => self::isAt([self::wrongValue($text, []) ?? INF], $secret, $response));
    }

    public function explain(array $prompt, array $secret, array $response): array
    {
        return array_any($secret['places'], fn (float $x): bool => abs($x - $response['x']) <= 3 * $secret['margin']) ? ['Estás muy cerca: muévelo un poco más.'] : [];
    }

    public function solution(array $secret): array
    {
        return ['x' => $secret['places']];
    }

    /**
     * Dónde la pendiente es la pedida: donde la diferencia llega a cero, la cruce o solo la toque.
     *
     * @return list<float>
     */
    private static function places(Formula $curve, int $size, float $slope): array
    {
        $off = function (float $x) use ($curve, $slope): float {
            [$a, $b] = [$curve->value(['x' => $x - 1e-4]), $curve->value(['x' => $x + 1e-4])];

            return $a === null || $b === null ? INF : abs(($b - $a) / 2e-4 - $slope);
        };
        $steps = 40 * $size;
        $sizes = array_map(fn (int $i): float => $off(-$size + $i / 20), range(0, $steps));
        $out = [];
        for ($i = 1; $i < $steps; $i++) {
            if ($sizes[$i] > $sizes[$i - 1] || $sizes[$i] > $sizes[$i + 1] || is_infinite($sizes[$i])) {
                continue;
            }
            [$from, $to] = [-$size + ($i - 1) / 20, -$size + ($i + 1) / 20];
            for ($n = 0; $n < 40; $n++) {
                [$a, $b] = [$from + ($to - $from) / 3, $to - ($to - $from) / 3];
                if ($off($a) < $off($b)) {
                    $to = $b;
                } else {
                    $from = $a;
                }
            }
            $x = round(($from + $to) / 2, 3);
            if ($off($x) < 0.02 && ($out === [] || $x - end($out) > 0.01)) {
                $out[] = $x === -0.0 ? 0.0 : $x;
            }
        }

        return $out;
    }
}
