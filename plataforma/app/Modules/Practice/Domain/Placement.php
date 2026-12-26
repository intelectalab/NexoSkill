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
}
