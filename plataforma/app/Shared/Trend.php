<?php

declare(strict_types=1);

namespace App\Shared;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Los últimos días comparados con los mismos días de antes, en pocos puntos para dibujarlos. Los días son los de la institución.
 *
 * @phpstan-type Shown array{now: float, before: float, series: list<array{from: string, now: float, before: float}>}
 */
final readonly class Trend
{
    /** Cuántos días junta cada punto. Todos los periodos se dividen exacto. */
    public const array STEPS = [7 => 1, 30 => 2, 90 => 6, 180 => 12];

    private function __construct(public int $days, public string $zone, private CarbonImmutable $today) {}

    public static function of(int $days): self
    {
        $zone = (string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima');

        return new self($days, $zone, CarbonImmutable::now($zone)->startOfDay());
    }

    /** Para el equipo de NexoSkill, que no está dentro de ninguna institución. */
    public static function in(int $days, string $zone): self
    {
        return new self($days, $zone, CarbonImmutable::now($zone)->startOfDay());
    }

    /** Cuándo empieza el periodo. */
    public function start(): CarbonImmutable
    {
        return $this->today->subDays($this->days - 1);
    }

    /** Desde cuándo hay que traer los datos: el periodo y el anterior. */
    public function since(): CarbonImmutable
    {
        return $this->start()->subDays($this->days);
    }

    /**
     * @param  iterable<object{at: string, value: string|int|float}>  $rows  cuándo y cuánto
     * @return Shown
     */
    public function show(iterable $rows): array
    {
        $step = self::STEPS[$this->days];
        $points = intdiv($this->days, $step);
        $now = $before = array_fill(0, $points, 0.0);
        foreach ($rows as $row) {
            $day = (int) round($this->since()->diffInDays(CarbonImmutable::parse($row->at)->setTimezone($this->zone)->startOfDay()));
            if ($day < 0 || $day >= 2 * $this->days) {
                continue;
            }
            $day < $this->days ? $before[intdiv($day, $step)] += (float) $row->value : $now[intdiv($day - $this->days, $step)] += (float) $row->value;
        }

        return ['now' => round(array_sum($now), 2), 'before' => round(array_sum($before), 2),
            'series' => array_map(fn (int $i): array => ['from' => $this->start()->addDays($i * $step)->toDateString(), 'now' => round($now[$i], 2), 'before' => round($before[$i], 2)], range(0, $points - 1))];
    }
}
