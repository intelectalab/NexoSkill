<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

/** Le toca el turno a quien esperaba un cupo y todavía tiene que comprar el curso. */
final readonly class SeatOffered
{
    public function __construct(public string $courseId, public string $courseTitle, public string $studentId) {}
}
