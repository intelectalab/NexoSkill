<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain;

/** Las estrellas de un niño. Las decide el servidor con lo que ya guardó: el navegador no las puede poner. */
final class Stars
{
    public const int GAME = 3;

    public const int REST = 1;

    /** Un juego da de una a tres, según su mejor intento. Terminar siempre gana una, y repetir nunca quita. */
    public static function ofGame(?float $bestPercent): int
    {
        return match (true) {
            $bestPercent === null, $bestPercent < 60.0 => 1,
            $bestPercent < 90.0 => 2,
            default => self::GAME,
        };
    }
}
