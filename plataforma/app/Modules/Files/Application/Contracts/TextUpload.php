<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;

/** Lo que se sube desde el editor de textos. */
final class TextUpload
{
    private const array MEGABYTES = ['image' => 10, 'file' => 20, 'audio' => 30, 'video' => 30];

    /** @return array{UploadedFile, 'image'|'file'|'audio'|'video'} sin límites propios valen los de fábrica: el equipo de NexoSkill no tiene institución */
    public static function read(Request $request, ?UploadLimits $limits = null): array
    {
        $request->validate(['kind' => ['required', 'in:image,file,audio,video']]);
        /** @var 'image'|'file'|'audio'|'video' $kind */
        $kind = $request->string('kind')->value();
        $limit = $limits === null ? self::MEGABYTES[$kind] : $limits->now()[$kind === 'file' ? 'document' : $kind];
        $request->validate(['file' => ['required', 'file', 'max:'.($limit * 1024)]], ['file.*' => "Sube un archivo de hasta $limit MB."]);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);

        return [$file, $kind];
    }
}
