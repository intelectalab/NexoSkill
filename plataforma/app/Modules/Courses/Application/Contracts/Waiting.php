<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

use Illuminate\Validation\ValidationException;

/** La lista de espera de los cursos llenos, vista desde quien espera. */
interface Waiting
{
    /**
     * Los cursos que espera esa persona.
     *
     * @return array<string, array{id: string, title: string, place: int, alone: bool}> por curso; place: 1 es quien sigue; alone: entra sin hacer nada más
     */
    public function of(string $studentId): array;

    /**
     * Espera un cupo de un curso que tendrá que comprar. Pedirlo dos veces no cambia su turno.
     *
     * @throws ValidationException en el campo «course», si el curso no está lleno
     */
    public function enter(string $courseId, string $studentId): void;
}
