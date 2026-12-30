<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/** Para llevar la ficha de cada imagen de la biblioteca (qué se ve, su autor y su licencia) a otra institución. El archivo va aparte: FileParcels. */
interface ImageParcels
{
    /**
     * @param  list<string>  $fileIds
     * @return list<array<string, mixed>> solo de los que son imágenes de la biblioteca
     */
    public function pack(array $fileIds): array;

    /**
     * En la institución actual, después de copiar sus archivos. Una que ya está se deja como está.
     *
     * @param  list<array<string, mixed>>  $images  lo que dio pack
     * @param  callable(string): string  $newId  el id que tiene aquí cada archivo
     */
    public function unpack(array $images, callable $newId): void;
}
