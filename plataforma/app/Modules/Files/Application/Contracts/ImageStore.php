<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

/**
 * Rehace cada imagen como WebP. Lo que no sea una imagen PNG, JPG o WebP se rechaza.
 * Al rehacerla no queda nada del archivo original, ni siquiera sus datos ocultos.
 */
interface ImageStore
{
    /**
     * De hasta 512 px, público dentro de la institución.
     *
     * @return string identificador del archivo
     *
     * @throws ValidationException en el campo «logo»
     */
    public function storeLogo(UploadedFile $upload): string;

    /**
     * De hasta 1600 px, para la entrada de la institución: la ve cualquiera.
     *
     * @return string identificador del archivo
     *
     * @throws ValidationException en el campo «photo»
     */
    public function storeEntrancePhoto(UploadedFile $upload): string;

    /**
     * De hasta 1600 px, para el inicio del alumno: la ve solo quien ya ingresó.
     *
     * @return string identificador del archivo
     *
     * @throws ValidationException en el campo «photo»
     */
    public function storeWelcomePhoto(UploadedFile $upload): string;

    /**
     * De hasta 1600 px, para una pregunta. Solo se entrega con un enlace temporal.
     *
     * @return array{id: string, ratio: float} archivo, y su ancho entre su alto
     *
     * @throws ValidationException en el campo «file»
     */
    public function storePicture(UploadedFile $upload): array;

    /**
     * Solo la rehace, sin guardarla: para lo que no es de ninguna institución.
     *
     * @return string el contenido del archivo WebP
     *
     * @throws ValidationException en el campo que se indique
     */
    public function toWebp(UploadedFile $upload, int $maxSide, string $field): string;

    /**
     * Quita del disco las que se acaban de guardar en una transacción que no terminó: su fila ya no existe.
     *
     * @param  list<string>  $fileIds  de storePicture
     */
    public function forgetPictures(array $fileIds): void;

    /** El contenido de una imagen de pregunta, en WebP. Null si no está. */
    public function pictureContent(string $fileId): ?string;

    /**
     * Pone en su lugar un recuadro que dice «Imagen retirada», también en las copias que haya en los textos de la institución.
     *
     * @param  list<string>  $fileIds
     */
    public function blank(array $fileIds): void;

    /** Borra una imagen de pregunta. Quien llama ya comprobó que nadie la usa. */
    public function deletePicture(string $fileId): void;
}
