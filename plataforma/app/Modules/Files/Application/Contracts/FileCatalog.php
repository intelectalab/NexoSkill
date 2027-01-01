<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

use Symfony\Component\HttpFoundation\Response;

/** Para que otros módulos usen archivos sin tocar su tabla ni su disco. */
interface FileCatalog
{
    /**
     * Archivos de esta institución, con lo que se muestra de ellos. Los de otra no existen aquí.
     *
     * @param  list<string>  $ids
     * @param  string|null  $purpose  solo los que se subieron para esto
     * @return array<string, array{id: string, name: string, size: int, mime: string, status: string}>
     */
    public function describe(array $ids, ?string $purpose = null): array;

    /** Enlace para descargarlo, que vence en 10 minutos y solo le sirve a esa persona. */
    public function temporaryLink(string $fileId, string $personId): string;

    /** Enlace para ver un PDF o una imagen en el navegador, sin descargarlo. Vence en 10 minutos y solo le sirve a esa persona. */
    public function viewLink(string $fileId, string $personId): string;

    /** Enlace al texto de un Word, para leerlo en la página sin descargarlo. Vence en 10 minutos y solo le sirve a esa persona. */
    public function textLink(string $fileId, string $personId): string;

    /**
     * Enlace para ver una imagen o un video durante una clase larga. Solo le sirve a esa persona, y es el mismo durante
     * una hora: la página no la vuelve a pedir en cada jugada.
     *
     * @param  bool  $small  una imagen que se ve chica, como en una carta: llega achicada
     */
    public function pictureLink(string $fileId, string $personId, bool $small = false): string;

    /**
     * Varios archivos en un zip. Quien llama ya comprobó que esa persona puede descargar cada uno.
     *
     * @param  array<string, string>  $files  identificador → con qué nombre entra
     */
    public function zip(array $files, string $name): Response;

    /** Entrega una imagen sin enlace firmado. Quien llama ya comprobó que cualquiera la puede ver. */
    public function openPicture(string $fileId): ?Response;

    /** Lo mismo con una imagen, un audio o un video. */
    public function openMedia(string $fileId): ?Response;
}
