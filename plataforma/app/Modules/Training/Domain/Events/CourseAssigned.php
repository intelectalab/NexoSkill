<?php

declare(strict_types=1);

namespace App\Modules\Training\Domain\Events;

/** A esas personas les toca un curso con fecha límite. */
final readonly class CourseAssigned
{
    /** @param array<string, string> $dueBy hasta cuándo tiene cada persona */
    public function __construct(public string $assignmentId, public string $courseId, public string $courseTitle, public bool $required, public array $dueBy) {}
}
