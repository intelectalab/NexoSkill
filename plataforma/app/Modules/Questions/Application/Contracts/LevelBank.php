<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/** Las cinco preguntas de una prueba de nivel, de fácil a difícil. No dice cuáles acertó: solo cuántas, al terminar. */
interface LevelBank
{
    /** Cuántas preguntas lleva. */
    public const int SIZE = 5;

    /** @param list<string> $courseIds */
    public function hasEnough(array $courseIds): bool;

    /**
     * @param  list<string>  $courseIds
     * @param  string|null  $topicId  solo de ese tema, si puede practicarlo
     */
    public function start(string $studentId, array $courseIds, ?string $topicId = null): string;

    /** @return array{total: int, answered: int, question: array<string, mixed>|null} la que toca; null: ya respondió todas */
    public function open(string $studentId, string $attemptId): array;

    /**
     * @param  array<array-key, mixed>  $response
     * @return int|null cuántas acertó, si con esta terminó
     */
    public function answer(string $studentId, string $attemptId, string $questionItemId, string $key, array $response): ?int;
}
