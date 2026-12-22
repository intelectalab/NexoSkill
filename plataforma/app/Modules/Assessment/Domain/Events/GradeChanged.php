<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Domain\Events;

/** El docente calificó una tarea, la devolvió para corregir o cambió una nota a mano. */
final readonly class GradeChanged
{
    /** @param 'GRADED'|'RETURNED'|'CHANGED' $how */
    public function __construct(public string $courseId, public string $studentId, public string $itemId, public string $how) {}
}
