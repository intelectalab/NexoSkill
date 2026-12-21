<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use RuntimeException;

/** La respuesta no se puede leer. El mensaje es para el alumno, y el intento no se gasta. */
final class InvalidResponse extends RuntimeException
{
    public static function foreign(): self
    {
        return new self('Esa respuesta no corresponde a esta pregunta. Vuelve a abrirla.');
    }
}
