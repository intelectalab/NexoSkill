<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain;

/** Lo que va dentro de una sección. Los nombres en la base son los del kit; en pantalla, los del alcance. */
enum ItemType: string
{
    case Text = 'LABEL';          // Texto a la vista, dentro de la sección
    case Page = 'TEXT';           // Página aparte
    case Link = 'LINK';
    case File = 'DOCUMENT';
    case Audio = 'AUDIO';
    case Folder = 'FOLDER';
    case Book = 'BOOK';
    case Activity = 'ACTIVITY';   // Preguntas del banco que se corrigen solas

    /** Un texto a la vista no se «completa»: no cuenta para el avance. */
    public function counts(): bool
    {
        return $this !== self::Text;
    }

    /** Se completa resolviéndola: ni abrirla ni marcarla alcanza. */
    public function isSolved(): bool
    {
        return $this === self::Activity;
    }

    public function fileKind(): ?string
    {
        return match ($this) {
            self::File, self::Folder => 'document',
            self::Audio => 'audio',
            default => null,
        };
    }
}
