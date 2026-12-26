<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Application\Contracts;

/** Si un curso tiene simulacros que mostrarle a ese alumno. Sin ninguno, la pestaña no aparece. */
interface CourseMocks
{
    /** Cuántos se armaron en ese curso, publicados o no. */
    public function count(string $courseId): int;

    public function has(string $studentId, string $courseId): bool;
}
