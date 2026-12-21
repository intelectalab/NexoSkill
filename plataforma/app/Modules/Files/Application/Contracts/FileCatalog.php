<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

/** Para que otros módulos usen archivos sin tocar su tabla ni su disco. */
interface FileCatalog
{
    /**
     * Archivos de esta institución, con lo que se muestra de ellos. Los de otra no existen aquí.
     *
     * @param  list<string>  $ids
     * @return array<string, array{id: string, name: string, size: int, mime: string, status: string}>
     */
    public function describe(array $ids): array;

    /** Enlace para descargarlo, que vence en 10 minutos y solo le sirve a esa persona. */
    public function temporaryLink(string $fileId, string $personId): string;
}
