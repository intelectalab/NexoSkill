<?php

declare(strict_types=1);

namespace App\Shared\Desk;

use Carbon\CarbonImmutable;
use DateTimeInterface;

/** Cuenta solo las horas en que se atiende: un ticket de un viernes por la noche empieza a contar el lunes. */
final readonly class WorkingClock
{
    /**
     * @param  list<int>  $days  de 1 (lunes) a 7 (domingo)
     * @param  array<string, mixed>  $holidays  los feriados, por fecha: ese día no se atiende
     */
    public function __construct(private array $days, private string $opens, private string $closes, private string $zone, private array $holidays = []) {}

    public function add(DateTimeInterface $from, int $minutes): CarbonImmutable
    {
        $at = CarbonImmutable::instance($from);
        // Con un día de atención a la semana, 500 horas son menos de diez años
        for ($day = $at->setTimezone($this->zone)->startOfDay(), $i = 0; $i < 5000; $day = $day->addDay(), $i++) {
            [$opens, $closes] = $this->hours($day);
            $start = $at->max($opens);
            $free = $this->works($day) && $start < $closes ? (int) floor($start->diffInMinutes($closes)) : 0;
            if ($free > 0 && $minutes <= $free) {
                return $start->addMinutes($minutes)->utc();
            }
            $minutes -= $free;
        }

        return $at;
    }

    /** Los minutos de atención entre dos momentos. Cero si el segundo ya pasó. */
    public function between(DateTimeInterface $from, DateTimeInterface $to): int
    {
        [$from, $to] = [CarbonImmutable::instance($from), CarbonImmutable::instance($to)];
        $minutes = 0;
        for ($day = $from->setTimezone($this->zone)->startOfDay(); $day < $to; $day = $day->addDay()) {
            [$opens, $closes] = $this->hours($day);
            [$start, $end] = [$from->max($opens), $to->min($closes)];
            if ($start < $end && $this->works($day)) {
                $minutes += (int) round($start->diffInMinutes($end));
            }
        }

        return $minutes;
    }

    private function works(CarbonImmutable $day): bool
    {
        return in_array($day->isoWeekday(), $this->days, true) && ! isset($this->holidays[$day->toDateString()]);
    }

    /** @return array{CarbonImmutable, CarbonImmutable} */
    private function hours(CarbonImmutable $day): array
    {
        return [$day->setTimeFromTimeString($this->opens), $day->setTimeFromTimeString($this->closes)];
    }
}
