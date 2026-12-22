<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

/** Un alumno terminó un elemento, o volvió a terminarlo: un reintento puede mejorar su nota. */
final readonly class WorkFinished
{
    public function __construct(public string $courseId, public string $studentId) {}
}
