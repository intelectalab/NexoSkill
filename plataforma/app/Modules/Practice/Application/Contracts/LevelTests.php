<?php

declare(strict_types=1);

namespace App\Modules\Practice\Application\Contracts;

/** «¿No sabes por dónde empezar?» Cinco preguntas de una categoría que proponen un nivel. La persona decide. No es nota. */
interface LevelTests
{
    /**
     * @param  list<string>  $courseIds  los que esa persona ve en la categoría
     * @return array{ready: bool, last: array{difficulty: string, at: string}|null, again_on: string|null} «again_on»: desde cuándo puede repetirla
     */
    public function state(string $studentId, string $category, array $courseIds): array;

    /**
     * Empieza una, o sigue la que dejó a medias.
     *
     * @param  list<string>  $courseIds
     * @return array{id: string, total: int, answered: int, question: array<string, mixed>|null}
     */
    public function start(string $studentId, string $category, array $courseIds): array;

    /**
     * @param  array<array-key, mixed>  $response
     * @return array{id: string, total: int, answered: int, question: array<string, mixed>|null, result: array{right: int, difficulty: string}|null} lo que sigue
     */
    public function answer(string $studentId, string $testId, string $questionItemId, string $key, array $response): array;
}
