<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Built;
use App\Modules\Questions\Domain\Ids;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\Kind;
use Random\Randomizer;

/**
 * Armar la caja: de una lámina cuadrada se quitan cuatro esquinas y se doblan los lados. El mayor volumen sale
 * cortando un sexto del lado. Dentro del margen vale todo; hasta el doble, la mitad.
 */
final class FoldBox implements Kind
{
    use Common;

    public function build(array $content, Ids $ids): Built
    {
        $clean = self::check($content, [
            'side' => ['required', 'numeric', 'between:6,120'],
            'margin' => ['required', 'numeric', 'between:0.25,5'],
            'show_volume' => ['boolean'],
        ], ['side.*' => 'Entre 6 y 120 centímetros.', 'margin.*' => 'Entre 0.25 y 5 centímetros.']);
        $side = round((float) $clean['side'], 1);
        if ((float) $clean['margin'] > $side / 12) {
            self::fail('margin', 'Es demasiado para esta lámina: casi cualquier corte valdría.');
        }

        return new Built(['side' => $side, 'show_volume' => (bool) ($clean['show_volume'] ?? false)], ['cut' => round($side / 6, 3), 'margin' => round((float) $clean['margin'], 2)]);
    }

    public function form(array $prompt, array $secret, array $feedback): array
    {
        return ['side' => $prompt['side'], 'margin' => $secret['margin'], 'show_volume' => $prompt['show_volume']];
    }

    public function present(array $prompt, array $secret, Randomizer $random): array
    {
        return ['side' => $prompt['side'], 'show_volume' => $prompt['show_volume']];
    }

    public function read(array $prompt, array $response): ?array
    {
        $cut = $response['cut'] ?? null;
        if ($cut === null) {
            return null;
        }

        return (is_int($cut) || is_float($cut)) && $cut > 0 && $cut < $prompt['side'] / 2 ? ['cut' => (float) $cut] : throw InvalidResponse::foreign();
    }

    public function grade(array $prompt, array $secret, array $response): float
    {
        $off = abs($response['cut'] - $secret['cut']) - 1e-9;

        return match (true) {
            $off <= $secret['margin'] => 1,
            $off <= 2 * $secret['margin'] => 0.5,
            default => 0,
        };
    }

    public function solution(array $secret): array
    {
        return ['cut' => $secret['cut']];
    }
}
