<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application\Contracts;

/**
 * La asistencia de un alumno. Quien llama ya comprobó que puede mirarla.
 *
 * @phpstan-type Counts array{PRESENT: int, LATE: int, ABSENT: int, EXCUSED: int, percent: int|null}
 */
interface StudentAttendance
{
    /**
     * @param  list<string>  $courseIds
     * @return array{total: Counts, courses: array<string, Counts>, days: list<array{id: string, course_id: string, date: string, title: string|null, status: string, reason: string|null, excuse: array{status: string, reason: string}|null}>} los días, del más nuevo al más antiguo
     */
    public function of(string $studentId, array $courseIds): array;

    /** La familia manda el motivo de una falta. */
    public function excuse(string $guardianId, string $studentId, string $sheetId, string $reason): void;

    /** @return list<string> quienes faltaron a ese curso ese día, justificados o no */
    public function absent(string $courseId, string $date): array;

    /**
     * A quiénes se les pasó lista ese día en alguno de esos cursos.
     *
     * @param  list<string>  $courseIds
     * @return array<string, bool> si vino, aunque sea a uno
     */
    public function marked(array $courseIds, string $date): array;
}
