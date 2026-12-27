<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

/** Un PDF o una imagen que el modelo tiene que mirar. */
final readonly class Attachment
{
    /** @param 'application/pdf'|'image/webp' $mime */
    public function __construct(public string $mime, public string $bytes) {}
}
