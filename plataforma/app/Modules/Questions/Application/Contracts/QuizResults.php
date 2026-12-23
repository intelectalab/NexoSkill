<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/** Lo que las notas del curso necesitan de los cuestionarios y de las respuestas abiertas. */
interface QuizResults
{
    /** @return array{questions: list<string>, message: string}|null los que no sirven en un cuestionario */
    public function unusable(string $courseId, string ...$questionIds): ?array;

    /**
     * La nota de cada alumno en cada cuestionario, según qué intento vale. Mientras falte calificar un intento no hay nota.
     *
     * @param  array<string, string>  $policies  BEST, AVERAGE, LAST o FIRST, por elemento
     * @param  list<string>|null  $studentIds  null: todos
     * @return array<string, array<string, array{percent: float|null, state: string}>> por elemento y alumno. state: OPEN, REVIEW o DONE
     */
    public function grades(array $policies, ?array $studentIds): array;

    /**
     * @param  list<string>  $itemIds
     */
    public function hasAttempts(array $itemIds): bool;

    /** Empezó un cuestionario y todavía no lo entrega. */
    public function inProgress(string $studentId, string $itemId): bool;

    /**
     * Intentos con respuestas abiertas por calificar, del más antiguo al más nuevo.
     *
     * @param  list<string>  $courseIds
     * @return list<array{id: string, course_id: string, item_id: string, student_id: string, answers: int, at: string}>
     */
    public function toReview(array $courseIds): array;
}
