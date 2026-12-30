<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

/** Dónde escribe el alumno: el editor en su sitio, el editor en una ventana, o un texto sin ayudas que den pistas de la forma. */
trait Placed
{
    private const array FIELD_RULES = ['field' => ['nullable', 'in:inline,window,plain']];

    private const array FIELD_MESSAGES = ['field.*' => 'Elige dónde escribe el alumno.'];

    private const array USUAL_FIELD = ['field' => 'inline'];
}
