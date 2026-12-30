<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/**
 * Cómo le fue al grupo en cada pregunta. Cuenta el primer intento de cada quien: en el segundo ya la conocía.
 * Quien llama ya comprobó que puede ver a esos alumnos.
 *
 * @phpstan-type Row array{id: string, items: list<string>, kind: string, stem: string, topic: string, answers: int, wrong: int, right: int, tells: int|null, chosen: array{text: string, percent: int}|null}
 */
interface QuestionStats
{
    /** Con menos respuestas no se dice cuánto distingue una pregunta: engaña. */
    public const int ENOUGH = 10;

    /**
     * @param  list<string>  $itemIds  cuestionarios y actividades
     * @param  list<string>|null  $studentIds  null: todos los que lo rindieron, aunque ya no estén en el curso
     * @return list<Row> en el orden en que aparecen
     */
    public function of(array $itemIds, ?array $studentIds, ?string $from = null, ?string $to = null): array;

    /**
     * @param  list<string>  $itemIds
     * @param  list<string>  $studentIds
     * @return array{wrong: list<string>, right: list<string>} quiénes la fallaron, aunque sea en parte, y quiénes no
     */
    public function people(string $questionId, array $itemIds, array $studentIds, ?string $from = null, ?string $to = null): array;

    /**
     * @param  list<string>  $itemIds
     * @param  list<string>  $studentIds
     * @return array<string, array{people: int, attempts: int, minutes: int|null, average: float|null}> por elemento; «minutes»: lo que tardó la mitad
     */
    public function attempts(array $itemIds, array $studentIds, ?string $from = null, ?string $to = null): array;
}
