<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain;

use Illuminate\Support\Carbon;
use stdClass;

/** Lo que las fechas del curso abren y cierran. Los días van como «2027-03-12», del reloj de la institución. */
final readonly class CourseDates
{
    private function __construct(private ?string $startsOn, private ?string $endsOn, private ?string $lastDay, private string $today) {}

    /** @param stdClass $row `starts_on`, `ends_on`, `access_days`, `after_end` y `after_days` del curso y, de la matrícula, `enrolled_at` y `restarted_at` */
    public static function of(stdClass $row, string $today, string $zone): self
    {
        $last = $row->ends_on === null ? null : match ($row->after_end) {
            'CLOSED' => (string) $row->ends_on,
            'DAYS' => self::plus((string) $row->ends_on, (int) $row->after_days),
            default => null,
        };
        if ($row->access_days !== null) {
            $entered = Carbon::parse($row->restarted_at ?? $row->enrolled_at)->setTimezone($zone)->toDateString();
            $own = self::plus($entered, (int) $row->access_days);
            $last = $last === null ? $own : min($last, $own);
        }

        return new self($row->starts_on, $row->ends_on, $last, $today);
    }

    /** @return array{reason: 'STARTS'|'ENDED', at: string}|null por qué hoy no se abre nada */
    public function lock(): ?array
    {
        return match (true) {
            $this->startsOn !== null && $this->today < $this->startsOn => ['reason' => 'STARTS', 'at' => $this->startsOn],
            $this->lastDay !== null && $this->today > $this->lastDay => ['reason' => 'ENDED', 'at' => $this->lastDay],
            default => null,
        };
    }

    /** Terminó: lo que se puede seguir viendo ya no recibe respuestas. */
    public function isOver(): bool
    {
        return $this->endsOn !== null && $this->today > $this->endsOn;
    }

    /** @return array{starts_on: string|null, ends_on: string|null, last_day: string|null} */
    public function toArray(): array
    {
        return ['starts_on' => $this->startsOn, 'ends_on' => $this->endsOn, 'last_day' => $this->lastDay];
    }

    private static function plus(string $day, int $days): string
    {
        return Carbon::parse($day)->addDays($days)->toDateString();
    }
}
