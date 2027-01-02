<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application\Contracts;

/**
 * La asistencia de las sesiones ya cerradas, contada para los reportes y para la nota. Quien llama ya comprobó que puede mirarla.
 * «percent»: de las clases que le tocaban, a cuántas asistió. Llegar tarde es asistir; una falta justificada no cuenta.
 *
 * @phpstan-type Count array{present: int, late: int, absent: int, excused: int, percent: int|null}
 * @phpstan-type Filter array{from: string|null, to: string|null, students: list<string>|null}
 */
interface AttendanceTally
{
    /**
     * @param  list<string>  $studentIds
     * @return array<string, Count> por alumno. Quien no tiene ninguna marca no aparece
     */
    public function ofCourse(string $courseId, array $studentIds): array;

    /**
     * Cada sesión del curso, de la más antigua a la más nueva, y la marca de cada alumno.
     *
     * @return array{sessions: list<array{id: string, date: string, title: string|null}>, marks: array<string, array<string, string>>} marcas por alumno y sesión
     */
    public function sheets(string $courseId): array;

    /**
     * @param  list<string>  $courseIds
     * @param  Filter  $filter
     * @param  int  $below  quién está por debajo de este porcentaje; solo cuenta a quien sigue en el curso
     * @return array<string, array{sessions: int, present: int, late: int, absent: int, excused: int, percent: int|null, low: int}> por curso. Uno sin sesiones no aparece
     */
    public function byCourse(array $courseIds, array $filter, int $below): array;

    /**
     * Los que siguen en el curso y están por debajo de ese porcentaje, del más bajo al más alto.
     *
     * @param  list<string>  $courseIds
     * @param  Filter  $filter
     * @param  int|null  $page  null: todos
     * @return array{total: int, rows: list<array{student_id: string, course_id: string, present: int, late: int, absent: int, excused: int, percent: int|null}>}
     */
    public function low(array $courseIds, array $filter, int $below, ?int $page, int $size = 25): array;

    /**
     * Las sesiones de cada alumno en cada mes, sumando sus cursos.
     *
     * @param  list<string>  $courseIds
     * @param  Filter  $filter
     * @return array<string, array<string, Count>> por alumno y mes, «2027-03»
     */
    public function byMonth(array $courseIds, array $filter): array;

    /**
     * Quiénes tienen alguna marca en esos cursos.
     *
     * @param  list<string>  $courseIds
     * @return list<string>
     */
    public function people(array $courseIds): array;
}
