<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Dar y quitar un sitio en un curso. Quien llama ya comprobó que puede. */
interface CourseSeats
{
    /**
     * Matricular dos veces no duplica.
     *
     * @param  list<string>  $studentIds
     * @return int cuántos entraron que no estaban
     */
    public function enroll(string $courseId, array $studentIds, string $how): int;

    /** Sale del curso; su avance se guarda por si vuelve. */
    public function remove(string $courseId, string $studentId): void;

    /**
     * Lo que se puede contar de un curso publicado a quien todavía no está en él: nada de su contenido.
     *
     * @param  list<string>|null  $courseIds  null: todos los publicados
     * @return array<string, array{id: string, title: string, summary: string|null, cover: array<string, mixed>|null, sections: list<array{title: string, items: int}>}>
     */
    public function brochure(?array $courseIds = null): array;
}
