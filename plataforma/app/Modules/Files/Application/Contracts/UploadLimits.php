<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

/**
 * Cuánto puede pesar lo que se sube, en MB.
 *
 * @phpstan-type Limits array{video: int, audio: int, document: int, image: int}
 */
interface UploadLimits
{
    /** @return Limits los de esta institución */
    public function now(): array;

    /** Lo que recibe el servidor de una vez: ningún ajuste puede pedir más. */
    public function ceiling(): int;

    /** @param Limits $limits */
    public function change(array $limits): void;
}
