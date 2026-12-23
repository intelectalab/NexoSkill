<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application\Contracts;

/** Las notas de un alumno, como él las ve. Quien llama ya comprobó que puede mirarlas. */
interface StudentGrades
{
    /** @return list<array<string, mixed>> cuántas evaluaciones tiene cada curso, cuántas con nota y su promedio */
    public function list(string $studentId): array;

    /** @return array<string, mixed> cada evaluación de un curso con su nota. 404 si el alumno no está en él */
    public function course(string $studentId, string $courseId): array;
}
