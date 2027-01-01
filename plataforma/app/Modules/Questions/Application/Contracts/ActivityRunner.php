<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

use Illuminate\Http\UploadedFile;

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
     * Las preguntas de un video, por su identificador. Si el docente agregó una después, se suma al mismo intento.
     *
     * @param  list<string>  $questionIds
     * @return array<string, array<string, mixed>>
     */
    public function gather(string $studentId, string $courseId, string $itemId, array $questionIds): array;

    /**
     * De un elemento, las preguntas que ese alumno ya cerró.
     *
     * @return list<string>
     */
    public function answered(string $studentId, string $itemId): array;

    /**
     * El mejor resultado de sus intentos terminados. Lo que espera al docente todavía no cuenta.
     *
     * @param  list<string>  $itemIds
     * @return array<string, float> porcentaje por elemento
     */
    public function best(string $studentId, array $itemIds): array;

    /**
     * Corrige una respuesta. Repetir la petición con la misma clave devuelve lo mismo y no gasta otro intento.
     *
     * @param  array<array-key, mixed>  $response
     * @return array{result: array<string, mixed>, finished: bool, percent: float|null}
     */
    public function answer(string $studentId, string $itemId, string $questionItemId, string $key, array $response): array;

    /**
     * Una jugada en un juego. Cada una lleva su turno: si no es el que toca, no cuenta y solo devuelve el tablero.
     *
     * @param  array<array-key, mixed>  $move
     * @return array{board: array<string, mixed>, result: array<string, mixed>|null, finished: bool, percent: float|null}
     */
    public function move(string $studentId, string $itemId, string $questionItemId, int $turn, array $move): array;

    /**
     * Coloca o toca una sola pieza de una lámina y le dice cómo quedó, una vez por pieza y antes de comprobar.
     *
     * @return array{right: bool, feedback: string, hint: string}|null null: aquí no se dice
     */
    public function piece(string $studentId, string $itemId, string $questionItemId, string $piece, string $target): ?array;

    /** Guarda la voz del alumno para responder una pregunta abierta de «Hablar». Devuelve el identificador del archivo. */
    public function record(string $studentId, string $itemId, string $questionItemId, UploadedFile $recording): string;
}
