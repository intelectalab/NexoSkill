<?php

declare(strict_types=1);

namespace App\Modules\Practice\Domain;

use Carbon\CarbonImmutable;

/** Cuándo vuelve una pregunta fallada: al día siguiente, a los 3 y a los 7 días. Solo avanza si la acierta sin ayuda cuando ya le tocaba. */
final readonly class Review
{
    private const array DAYS = [1, 3, 7];

    /** @param string|null $on AAAA-MM-DD; null: ya no vuelve */
    public function __construct(public int $step = 0, public ?string $on = null) {}

    public function after(Answer $answer, string $today): self
    {
        if ($answer === Answer::Wrong) {
            return self::at(0, $today);
        }
        if ($this->on === null || $this->on > $today) {
            return $this;
        }
        if ($answer === Answer::Helped) {
            return self::at($this->step, $today, days: 1);
        }

        return isset(self::DAYS[$this->step + 1]) ? self::at($this->step + 1, $today) : new self;
    }

    private static function at(int $step, string $today, ?int $days = null): self
    {
        return new self($step, CarbonImmutable::parse($today)->addDays($days ?? self::DAYS[$step])->toDateString());
    }
}
