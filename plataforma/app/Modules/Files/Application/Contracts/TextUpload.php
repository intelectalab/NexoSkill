<?php

declare(strict_types=1);

namespace App\Modules\Files\Application\Contracts;

use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;

/** Lo que se sube desde el editor de textos. */
final class TextUpload
{
    private const array MEGABYTES = ['image' => 10, 'file' => 20, 'audio' => 30];

    /** @return array{UploadedFile, 'image'|'file'|'audio'} */
    public static function read(Request $request): array
    {
        $request->validate(['kind' => ['required', 'in:image,file,audio']]);
        /** @var 'image'|'file'|'audio' $kind */
        $kind = $request->string('kind')->value();
        $limit = self::MEGABYTES[$kind];
        $request->validate(['file' => ['required', 'file', 'max:'.($limit * 1024)]], ['file.*' => "Sube un archivo de hasta $limit MB."]);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);

        return [$file, $kind];
    }
}
