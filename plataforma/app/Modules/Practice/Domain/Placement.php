<?php

declare(strict_types=1);

namespace App\Modules\Practice\Domain;

/** Qué nivel propone la prueba. Los cortes son un punto de partida: se revisan con resultados reales. */
final class Placement
{
    /** @return 'BASIC'|'MIDDLE'|'ADVANCED' */
    public static function of(int $right): string
    {
        return match (true) {
            $right <= 1 => 'BASIC',
            $right <= 3 => 'MIDDLE',
            default => 'ADVANCED',
        };
    }

    /**
     * Por cuál de los niveles que tiene un tema conviene empezar.
     *
     * @param  non-empty-list<int>  $levels  de menor a mayor
     */
    public static function level(int $right, array $levels): int
    {
        $last = count($levels) - 1;

        return $levels[match (self::of($right)) {
            'BASIC' => 0,
            'MIDDLE' => intdiv($last, 2),
            'ADVANCED' => $last,
        }];
    }
}
