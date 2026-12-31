<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

use Illuminate\Validation\ValidationException;

/** Preguntas que el docente escribe o pega para una partida, con las mismas reglas que al traerlas de un Word. */
interface LiveWriting
{
    /**
     * Cuáles entran y qué les falta a las demás, sin guardar nada. Se detiene si no puede entrar al banco del curso.
     *
     * @return array{ready: int, problems: list<array{line: int|null, name: string, message: string}>}
     *
     * @throws ValidationException si no se puede leer
     */
    public function look(string $courseId, string $text): array;

    /**
     * Las guarda como borrador en el banco del curso. Una que ya estaba no entra dos veces: se juega la que hay.
     *
     * @return list<string> la versión de cada una, en el orden en que se escribieron
     *
     * @throws ValidationException si no se puede leer
     */
    public function keep(string $courseId, string $text): array;
}
