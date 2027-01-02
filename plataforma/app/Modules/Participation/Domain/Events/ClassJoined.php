<?php

declare(strict_types=1);

namespace App\Modules\Participation\Domain\Events;

/** Un alumno entró a la sala de una clase en vivo. Puede repetirse: cada vez que entra. */
final readonly class ClassJoined
{
    public function __construct(public string $itemId, public string $studentId) {}
}
