<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application\Contracts;

use App\Shared\Files\UnreadableFile;

/** Personas que llegan en una lista desde otro módulo: a quien ya tiene cuenta se le encuentra y a los demás se les crea. */
interface StudentIntake
{
    /**
     * Las cuentas nuevas se crean solo si el rol de quien hace la petición permite agregar personas.
     *
     * @return array{ids: list<string>, created: int, errors: list<array{row: int, name: string, message: string}>, keys: list<array{name: string, code: string|null, key: string}>} ids: todas las que quedaron, nuevas o no
     *
     * @throws UnreadableFile
     */
    public function fromSheet(string $path, string $extension): array;
}
