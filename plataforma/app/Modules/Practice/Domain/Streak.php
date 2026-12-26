<?php

declare(strict_types=1);

namespace App\Modules\Practice\Domain;

use Carbon\CarbonImmutable;

/** Semanas seguidas de práctica. Una semana vale con cinco días: perdona dos. La de hoy no se da por perdida antes de terminar. */
final class Streak
{
    public const int DAYS = 5;

    /**
     * @param  list<string>  $days  fechas AAAA-MM-DD
     * @return array{weeks: int, days: int} las semanas seguidas y cuántos días lleva esta
     */
    public static function count(array $days, string $today): array
    {
        $practiced = [];
        foreach (array_unique($days) as $day) {
            $monday = CarbonImmutable::parse($day)->startOfWeek(CarbonImmutable::MONDAY)->toDateString();
            $practiced[$monday] = ($practiced[$monday] ?? 0) + 1;
        }
        $week = CarbonImmutable::parse($today)->startOfWeek(CarbonImmutable::MONDAY);
        $now = $practiced[$week->toDateString()] ?? 0;
        $weeks = $now >= self::DAYS ? 1 : 0;
        for ($week = $week->subWeek(); ($practiced[$week->toDateString()] ?? 0) >= self::DAYS; $week = $week->subWeek()) {
            $weeks++;
        }

        return ['weeks' => $weeks, 'days' => $now];
    }
}
