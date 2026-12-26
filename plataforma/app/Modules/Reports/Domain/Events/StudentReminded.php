<?php

declare(strict_types=1);

namespace App\Modules\Reports\Domain\Events;

/** Alguien que enseña el curso le pidió a un alumno que vuelva. */
final readonly class StudentReminded
{
    public function __construct(public string $studentId, public string $courseId, public string $courseTitle) {}
}
