<?php

declare(strict_types=1);

namespace App\Modules\Files\Domain;

/** Lo que se puede subir. Se reconoce por el contenido, no por el nombre. Nunca SVG ni HTML. */
enum FileKind: string
{
    case Document = 'document';
    case Audio = 'audio';
    case Image = 'image';
    /** Lo que entrega un alumno en una tarea, además de fotos */
    case Work = 'work';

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
            self::Audio => ['audio/mpeg' => 'mp3', 'audio/mp4' => 'm4a', 'audio/x-m4a' => 'm4a', 'audio/ogg' => 'ogg', 'audio/wav' => 'wav', 'audio/x-wav' => 'wav', 'audio/webm' => 'webm',
                // Lo que graba un navegador se reconoce como video aunque solo tenga voz. Se entrega siempre como audio
                'video/webm' => 'webm', 'video/mp4' => 'm4a'],
            self::Work => [
                'application/pdf' => 'pdf',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'xlsx',
                'application/zip' => 'zip',
            ],
            self::Image => ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'],
        };
    }

    /** Con qué tipo se guarda y se entrega. */
    public function servedAs(string $mime): string
    {
        return $this === self::Audio ? str_replace('video/', 'audio/', $mime) : $mime;
    }

    public function maxMegabytes(): int
    {
        return match ($this) {
            self::Audio => 30,
            self::Work => 25,
            self::Document => 20,
            self::Image => 5,
        };
    }
}
