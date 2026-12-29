<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Contracts;

/** Otro módulo que muestra imágenes de la biblioteca. Se registra con la etiqueta de abajo. */
interface ImageUse
{
    public const string TAG = 'images.uses';

    /** Dónde está puesta, para decir por qué no se puede borrar. Null: no la usa. */
    public function where(string $imageId): ?string;
}
