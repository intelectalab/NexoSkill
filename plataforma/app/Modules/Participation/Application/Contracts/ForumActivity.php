<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application\Contracts;

/** Cuánto participó cada quien en los foros. */
interface ForumActivity
{
    /**
     * Temas y respuestas que siguen a la vista.
     *
     * @param  list<string>  $studentIds
     * @return array<string, array<string, int>> por alumno y curso
     */
    public function posts(array $studentIds): array;

    /**
     * Quién escribió en cada foro, cuánto y desde cuándo.
     *
     * @param  list<string>  $items
     * @param  list<string>  $studentIds
     * @return array<string, array<string, array{count: int, at: string}>> por foro y alumno
     */
    public function written(array $items, array $studentIds): array;

    /** @return list<array{topic: string, title: string|null, body: string, at: string, reply: bool}> lo que escribió una persona, en orden */
    public function messages(string $item, string $studentId): array;
}
