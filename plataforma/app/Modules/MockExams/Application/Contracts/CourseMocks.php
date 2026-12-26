<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Application\Contracts;

/** Si un curso tiene simulacros que mostrarle a ese alumno. Sin ninguno, la pestaña no aparece. */
interface CourseMocks
{
    public function has(string $studentId, string $courseId): bool;
}
