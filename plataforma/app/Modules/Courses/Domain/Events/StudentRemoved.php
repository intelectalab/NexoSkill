<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

/** Alguien dejó de estar en un curso. Se atiende en la misma transacción. */
final readonly class StudentRemoved
{
    public function __construct(public string $courseId, public string $studentId) {}
}
