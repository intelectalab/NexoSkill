<?php

declare(strict_types=1);

namespace App\Modules\Files\Infrastructure;

interface VirusScanner
{
    /** Verdadero si el archivo está limpio. Una excepción si no se pudo revisar: se reintenta. */
    public function isClean(string $path): bool;
}
