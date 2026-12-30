<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application\Contracts;

/**
 * Para llevar los certificados de un curso a otra institución: cómo son y qué piden, nunca los que ya se dieron.
 * Quien llama ya comprobó que las dos partes lo aceptaron.
 */
interface CertificateParcels
{
    /** @return array{settings: list<array<string, mixed>>, templates: list<array<string, mixed>>} solo datos */
    public function pack(string $courseId): array;

    /**
     * Los deja en ese curso de la institución actual, con sus plantillas como propias del curso. Sus imágenes ya se copiaron.
     *
     * @param  array{settings: list<array<string, mixed>>, templates: list<array<string, mixed>>}  $parcel  lo que dio pack, con los ids de los archivos ya cambiados
     * @param  callable(string): string  $newId  el id que le toca aquí a cada cosa, siempre el mismo
     * @return array{certificates: array<string, string>, left: list<string>} el que toca a cada certificado; left: qué no pasó y por qué
     */
    public function unpack(array $parcel, string $courseId, callable $newId): array;
}
