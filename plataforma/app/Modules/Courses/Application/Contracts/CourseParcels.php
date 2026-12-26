<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

use Illuminate\Validation\ValidationException;

/**
 * Para llevar un curso de una institución a otra: lo que se armó, nunca sus alumnos ni sus notas.
 * Quien llama ya comprobó que las dos partes lo aceptaron.
 */
interface CourseParcels
{
    /** @return array<string, mixed> solo datos: se puede leer en una institución y escribir en otra */
    public function pack(string $courseId): array;

    /**
     * Lo crea en la institución actual, sin publicar y a cargo de quien hace la petición.
     *
     * @param  array<string, mixed>  $parcel  lo que dio pack
     * @param  callable(string): string  $newId  el id que le toca aquí a cada cosa, siempre el mismo
     * @return array{id: string, added: bool, left: list<string>} added: falso si ya estaba; left: qué no pasó y por qué
     *
     * @throws ValidationException si no cabe en el plan
     */
    public function unpack(array $parcel, callable $newId): array;
}
