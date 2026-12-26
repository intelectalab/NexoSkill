<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application\Contracts;

/** El promedio de cada alumno en un curso, para quien no lleva las notas. */
interface CourseResults
{
    /**
     * @param  list<string>  $studentIds
     * @param  bool  $closing  al cerrar el curso, lo que nunca entregó vale cero aunque el curso no lo cuente todavía
     * @return array<string, array{shown: string|null, passes: bool, waiting: int}> «shown» null: todavía no hay nota. «waiting»: cuántas entregas esperan al docente
     */
    public function finals(string $courseId, array $studentIds, bool $closing = false): array;

    /** Con qué nota se aprueba, como se muestra. Null si el curso no tiene nada calificado. */
    public function passMark(string $courseId): ?string;

    /**
     * Lo que los alumnos entregaron y nadie calificó todavía.
     *
     * @param  list<string>  $courseIds
     * @return array{answers: int, tasks: int}
     */
    public function ungraded(array $courseIds): array;
}
