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

    /**
     * Lo que lleva nota en la versión publicada, en su orden.
     *
     * @return list<array{id: string, type: string, title: string}>
     */
    public function graded(string $courseId): array;

    /**
     * La nota de un alumno en cada cosa que se califica, de 0 a 100.
     *
     * @return array<string, array{percent: float|null, state: string}> state: REVIEW espera al docente
     */
    public function marks(string $courseId, string $studentId): array;

    /**
     * El promedio de cada alumno y su nota en cada cosa que se califica, como se muestran.
     *
     * @param  list<string>  $studentIds
     * @return array<string, array{final: string|null, passes: bool, marks: list<array{title: string, shown: string|null}>}> por alumno
     */
    public function table(string $courseId, array $studentIds): array;

    /**
     * El resumen de las notas de esos alumnos: promedio, mediana, cuántos aprueban y cuántos hay en cada décima de la escala.
     *
     * @param  list<string>  $studentIds
     * @return array{graded: int, passing: int, mean: string|null, median: string|null, pass: string, bands: list<array{from: string, to: string, passing: int, count: int}>}|null null: el curso no tiene nada calificado
     */
    public function summary(string $courseId, array $studentIds): ?array;

    /** Con qué porcentaje se aprueba en la escala del curso. */
    public function passPercent(string $courseId): float;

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
