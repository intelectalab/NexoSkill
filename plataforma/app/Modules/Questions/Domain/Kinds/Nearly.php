<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

/** Comparar un número con el que escribió el alumno. */
trait Nearly
{
    /** Un entero tiene que ser exacto. Si lleva decimales, basta con dos bien redondeados. */
    private static function nearly(float $expected, float $given): bool
    {
        return abs($expected - $given) <= (abs($expected - round($expected)) < 1e-9 ? 1e-6 : 0.0051) * max(1, abs($expected));
    }
}
