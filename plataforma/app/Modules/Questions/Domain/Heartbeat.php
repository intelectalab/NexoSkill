<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/** El trazo de un corazón, con papel de 25 mm por segundo: cada cuadro chico son 0.04 segundos. */
final class Heartbeat
{
    private const float START = 0.355;

    private const float SAMPLE = 0.005;

    /** Cuánto separa un latido irregular del siguiente, en proporción al ritmo medio. */
    private const array UNEVEN = [1, 0.72, 1.35, 0.85, 1.2, 0.65, 1.15, 0.95, 1.3, 0.8];

    /**
     * El inicio de cada latido que se ve completo.
     *
     * @return list<float>
     */
    public static function beats(bool $regular, float $rate, float $seconds): array
    {
        $out = [];
        for ($i = 0, $at = self::START; $at + 0.1 < $seconds; $i++) {
            $out[] = round($at, 4);
            $at += 60 / $rate * ($regular ? 1 : self::UNEVEN[$i % count(self::UNEVEN)]);
        }

        return $out;
    }

    /**
     * Los segundos entre un latido y el siguiente, para escucharlos.
     *
     * @return list<float>
     */
    public static function gaps(bool $regular, float $rate, int $count): array
    {
        return array_map(fn (int $i): float => round(60 / $rate * ($regular ? 1 : self::UNEVEN[$i % count(self::UNEVEN)]), 3), range(0, $count - 1));
    }

    /** Dónde está el pico alto de un latido. */
    public static function peak(float $beat): float
    {
        return round($beat + 0.045, 3);
    }

    /** Dónde está la onda baja que viene después del pico. */
    public static function wave(float $beat, float $rate): float
    {
        return round($beat + 0.045 + min(0.28, 60 / $rate * 0.36), 3);
    }

    /**
     * La altura del trazo cada 5 milésimas de segundo.
     *
     * @param  list<float>  $beats
     * @return list<float>
     */
    public static function trace(array $beats, float $rate, float $seconds, float $pr = 0.16): array
    {
        $bump = fn (float $t, float $center, float $width): float => abs($t - $center) > 5 * $width ? 0.0 : exp(-(($t - $center) / $width) ** 2 / 2);
        $out = [];
        for ($i = 0; $i <= (int) round($seconds / self::SAMPLE); $i++) {
            $t = $i * self::SAMPLE;
            $height = 0.0;
            foreach ($beats as $beat) {
                $height += 0.17 * $bump($t, $beat - $pr + 0.045, 0.018) - 0.1 * $bump($t, $beat + 0.02, 0.007) + $bump($t, $beat + 0.045, 0.01)
                    - 0.24 * $bump($t, $beat + 0.072, 0.009) + 0.26 * $bump($t, self::wave($beat, $rate), 0.042);
            }
            $out[] = round($height, 2);
        }

        return $out;
    }
}
