<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application\Contracts;

/** El horario de la semana, para los módulos que lo muestran. */
interface WeeklySchedule
{
    /** @return list<array<string, mixed>> los bloques de los cursos de ese alumno. No comprueba quién pregunta */
    public function ofStudent(string $studentId): array;
}
