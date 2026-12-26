<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

use Illuminate\Validation\ValidationException;

/** Para llevar archivos de una institución a otra. Quien llama ya comprobó que las dos partes lo aceptaron. */
interface FileParcels
{
    /**
     * De la institución actual, los que ya pasaron el antivirus. Los demás no vienen.
     *
     * @param  list<string>  $ids
     * @return list<array<string, mixed>>
     */
    public function pack(array $ids): array;

    /**
     * Los copia en la institución actual, a nombre de quien los trae. Uno que ya se había traído no se repite.
     *
     * @param  list<array<string, mixed>>  $files  lo que dio pack
     * @param  callable(string): string  $newId  el id que le toca aquí a cada uno, siempre el mismo
     * @return list<string> dónde quedaron, por si hay que deshacerlo
     *
     * @throws ValidationException si no caben
     */
    public function unpack(array $files, string $owner, callable $newId): array;

    /** @param list<string> $paths */
    public function discard(array $paths): void;
}
