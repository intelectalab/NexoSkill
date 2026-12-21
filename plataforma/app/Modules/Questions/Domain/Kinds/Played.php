<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

/** Lo que comparten los juegos: no se responden de una vez y se juegan una sola vez por intento. */
trait Played
{
    use Common;

    public function read(array $prompt, array $response): ?array
    {
        return null;
    }

    public function tries(array $prompt): int
    {
        return 1;
    }

    public function over(array $state): bool
    {
        return $state['over'];
    }
}
