<?php

declare(strict_types=1);

namespace App\Modules\Practice\Domain;

/** Cómo terminó una pregunta. */
enum Answer: string
{
    /** A la primera. */
    case Clean = 'CLEAN';

    /** Con la pista: hay que repetirlo después. */
    case Helped = 'HELPED';

    case Wrong = 'WRONG';

    public static function of(float $fraction, int $try): self
    {
        return match (true) {
            $fraction < 1 => self::Wrong,
            $try > 1 => self::Helped,
            default => self::Clean,
        };
    }
}
