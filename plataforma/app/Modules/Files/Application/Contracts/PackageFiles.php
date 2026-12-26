<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

use Illuminate\Validation\ValidationException;

/** Un archivo grande que otro módulo arma y revisa por su cuenta. Ocupa el espacio de la institución como los demás. */
interface PackageFiles
{
    /** @throws ValidationException en «file», si a esta persona o a su institución ya no le queda espacio */
    public function check(int $bytes): void;

    /** Anota uno que ya está en el disco. Devuelve su id. */
    public function register(string $path, string $name, int $bytes, string $purpose): string;

    /** Lo que resultó de revisarlo, y cuánto ocupa todo lo suyo. */
    public function settle(string $id, bool $clean, int $bytes): void;

    public function forget(string $id): void;

    /** Falla si el antivirus no contesta. */
    public function isClean(string $path): bool;
}
