<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Application\Contracts;

use Illuminate\Validation\ValidationException;

/** Cómo se juega la partida de una actividad: en clase, con su docente, o programada, cada alumno cuando puede. Quien llama ya comprobó que puede editar el curso. */
interface GameSetup
{
    /**
     * Lo que se eligió en el formulario, revisado. En la programada las preguntas quedan elegidas aquí: todos juegan las mismas.
     *
     * @param  array<string, mixed>  $data
     * @param  array<string, mixed>  $before  lo guardado
     * @return array<string, mixed>
     *
     * @throws ValidationException con los campos en «shared.…»
     */
    public function read(string $courseId, array $data, array $before): array;

    /**
     * Lo guardado, con el enunciado de cada pregunta. Nunca su respuesta.
     *
     * @param  array<string, mixed>  $settings
     * @return array<string, mixed>
     */
    public function shown(string $courseId, array $settings): array;

    /**
     * Lo que va en la foto, con la versión de cada pregunta.
     *
     * @param  array<string, mixed>  $settings  como las da `shown`
     * @return array{settings: array<string, mixed>, problem: string|null}
     */
    public function publish(string $courseId, string $itemId, array $settings): array;
}
