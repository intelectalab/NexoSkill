<?php

declare(strict_types=1);

namespace App\Modules\Files\Domain;

/** Lo que se puede subir. Se reconoce por el contenido, no por el nombre. Nunca SVG ni HTML. */
enum FileKind: string
{
    case Document = 'document';
    case Audio = 'audio';
    case Image = 'image';

    /** @return array<string, string> tipo real → extensión con que se entrega */
    public function types(): array
    {
        return match ($this) {
            self::Document => [
                'application/pdf' => 'pdf',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'xlsx',
                'application/vnd.openxmlformats-officedocument.presentationml.presentation' => 'pptx',
                'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp',
                'text/plain' => 'txt',
            ],
            self::Audio => ['audio/mpeg' => 'mp3', 'audio/mp4' => 'm4a', 'audio/x-m4a' => 'm4a', 'audio/ogg' => 'ogg', 'audio/wav' => 'wav', 'audio/x-wav' => 'wav', 'audio/webm' => 'webm'],
            self::Image => ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'],
        };
    }

    public function maxMegabytes(): int
    {
        return match ($this) {
            self::Audio => 30,
            self::Document => 20,
            self::Image => 5,
        };
    }
}
