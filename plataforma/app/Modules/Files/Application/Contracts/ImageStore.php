<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

interface ImageStore
{
    /**
     * Rehace la imagen como WebP de hasta 512 px. Lo que no sea una imagen PNG, JPG o WebP se rechaza.
     * Al rehacerla no queda nada del archivo original, ni siquiera sus datos ocultos.
     *
     * @return string identificador del archivo, público dentro de la institución
     *
     * @throws ValidationException
     */
    public function storeLogo(UploadedFile $upload): string;
}
