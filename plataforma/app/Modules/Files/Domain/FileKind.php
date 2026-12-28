<?php

declare(strict_types=1);

namespace App\Modules\Files\Domain;

/** Lo que se puede subir. Se reconoce por el contenido, no por el nombre. Nunca SVG ni HTML. */
enum FileKind: string
{
    public const string WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    case Document = 'document';
    case Audio = 'audio';
    /** El video de una clase. Los largos van en YouTube, Vimeo o Bunny */
    case Video = 'video';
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
            self::Video => ['video/mp4' => 'mp4', 'video/x-m4v' => 'mp4', 'video/webm' => 'webm'],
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
        return $this === self::Audio ? str_replace('video/', 'audio/', $mime) : str_replace('video/x-m4v', 'video/mp4', $mime);
    }

    public function maxMegabytes(): int
    {
        return match ($this) {
            self::Audio, self::Video => 30,
            self::Work, self::Document => 25,
            self::Image => 5,
        };
    }
}
