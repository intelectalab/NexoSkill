<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/** Con varios intentos, cuál vale. */
enum AttemptPolicy: string
{
    case Best = 'BEST';
    case Average = 'AVERAGE';
    case Last = 'LAST';
    case First = 'FIRST';

    /** @param list<float> $percents en el orden en que se rindieron */
    public function pick(array $percents): ?float
    {
        return $percents === [] ? null : match ($this) {
            self::Best => max($percents),
            self::Average => round(array_sum($percents) / count($percents), 2),
            self::Last => $percents[count($percents) - 1],
            self::First => $percents[0],
        };
    }
}
