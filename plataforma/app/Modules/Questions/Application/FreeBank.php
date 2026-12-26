<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

/**
 * Un banco de imágenes de uso libre.
 *
 * @phpstan-type FreeImage array{origin: string, ref: string, title: string, author: string, license: string, license_url: string, source: string, ratio: float, preview: string}
 */
interface FreeBank
{
    /** Si se puede usar: hay bancos que piden una llave. */
    public function isOpen(): bool;

    /**
     * Solo las que permiten usarse en un servicio pagado y no son para adultos.
     *
     * @return array{images: list<FreeImage>, more: bool}
     *
     * @throws FreeBankFailed
     */
    public function search(string $words, int $page): array;

    /**
     * La imagen, con sus datos vueltos a pedir a la fuente: la licencia pudo cambiar desde la búsqueda.
     *
     * @return array{image: FreeImage, bytes: string}|null null si ya no está o su licencia ya no sirve
     *
     * @throws FreeBankFailed
     */
    public function take(string $ref): ?array;

    /** @throws FreeBankFailed */
    public function preview(string $address): string;
}
