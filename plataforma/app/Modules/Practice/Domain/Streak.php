<?php

declare(strict_types=1);

namespace App\Modules\Practice\Domain;

use Carbon\CarbonImmutable;

/** Días seguidos de práctica. Si hoy todavía no practica, cuenta hasta ayer. */
final class Streak
{
    /** @param list<string> $days fechas AAAA-MM-DD */
    public static function count(array $days, string $today): int
    {
        $day = CarbonImmutable::parse($today);
        if (! in_array($today, $days, true)) {
            $day = $day->subDay();
        }
        for ($count = 0; in_array($day->toDateString(), $days, true); $count++) {
            $day = $day->subDay();
        }

        return $count;
    }
}
