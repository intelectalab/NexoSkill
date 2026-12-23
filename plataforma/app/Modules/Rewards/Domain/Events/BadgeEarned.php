<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Domain\Events;

/** Un alumno cumplió la condición de una insignia. La de un reto no lo avisa: se la muestra el propio reto. */
final readonly class BadgeEarned
{
    public function __construct(public string $studentId, public string $badgeId, public string $name) {}
}
