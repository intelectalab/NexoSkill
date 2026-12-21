<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/**
 * El alumno resuelve las preguntas de un elemento de su curso. Quien llama ya comprobó que está
 * matriculado y que el elemento se abre. La respuesta correcta sale de aquí solo al cerrar cada pregunta.
 */
interface ActivityRunner
{
    /**
     * El intento en curso o el último terminado. Si no hay ninguno, empieza.
     *
     * @param  list<string>  $questionIds
     * @return array<string, mixed>
     */
    public function open(string $studentId, string $courseId, string $itemId, array $questionIds): array;

    /**
     * Empieza de nuevo, si el anterior ya terminó.
     *
     * @param  list<string>  $questionIds
     * @return array<string, mixed>
     */
    public function again(string $studentId, string $courseId, string $itemId, array $questionIds): array;

    /**
     * Corrige una respuesta. Repetir la petición con la misma clave devuelve lo mismo y no gasta otro intento.
     *
     * @param  array<array-key, mixed>  $response
     * @return array{result: array<string, mixed>, finished: bool, percent: float|null}
     */
    public function answer(string $studentId, string $itemId, string $questionItemId, string $key, array $response): array;
}
