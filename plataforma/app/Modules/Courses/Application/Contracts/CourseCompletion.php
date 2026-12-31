<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Quién terminó un curso y cuándo, también si después lo lleva otra vez. Quien llama ya comprobó que puede preguntar. */
interface CourseCompletion
{
    /**
     * @param  list<string>  $courseIds
     * @param  string|null  $studentId  solo de esa persona
     * @return array<string, array<string, array{percent: int, enrolled_at: string, done_at: string|null, before_at: string|null, again: bool}>> por curso y persona;
     *                                                                                                                                           «again»: lo lleva otra vez y «done_at» es de la vez anterior; «before_at»: la vez anterior de quien ya lo terminó de nuevo
     */
    public function of(array $courseIds, ?string $studentId = null): array;

    /**
     * El nombre que ven los alumnos: el de la versión publicada, no el que se está corrigiendo.
     *
     * @param  list<string>  $courseIds
     * @return array<string, string>
     */
    public function titles(array $courseIds): array;

    /** ¿Tiene algo obligatorio? Sin eso, nadie podría terminarlo. */
    public function canBeFinished(string $courseId): bool;

    /** Empieza otra vez un curso que ya terminó. Sus notas y sus entregas se guardan, y vuelve a tener intentos. */
    public function restart(string $courseId, string $studentId): void;
}
