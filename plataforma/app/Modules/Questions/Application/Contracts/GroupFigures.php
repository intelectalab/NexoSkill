<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/** Cómo le va a un grupo en un curso, en cifras que no señalan a nadie. */
interface GroupFigures
{
    /** Con menos personas no se da ninguna cifra: se sabría de quién es. */
    public const int LEAST = 5;

    /**
     * @param  list<string>|null  $studentIds  null: todos los que respondieron algo
     * @return array{people: int, answers: int, percent: int|null, hardest: array{topic: string, percent: int}|null} percent: cuánto acertaron, de 0 a 100. Con menos de cinco personas, null
     */
    public function of(string $courseId, ?array $studentIds = null): array;

    /**
     * Preguntas que ya se respondieron en ese curso, como las ve un alumno y sin su respuesta. Solo las que no llevan archivos.
     *
     * @return list<array{kind: string, prompt: array<string, mixed>}>
     */
    public function samples(string $courseId, int $count): array;
}
