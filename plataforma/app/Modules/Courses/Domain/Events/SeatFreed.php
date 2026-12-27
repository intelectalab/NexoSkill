<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

/** Puede haber lugar en un curso: alguien salió o cambiaron sus cupos o sus fechas. */
final readonly class SeatFreed
{
    public function __construct(public string $courseId) {}
}
