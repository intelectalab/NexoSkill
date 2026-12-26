<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Application;

use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;

/** Dónde está cada cosa en el disco. */
final class PackageDisk
{
    public static function disk(): Filesystem
    {
        return Storage::disk(config()->string('filesystems.files_disk'));
    }

    public static function path(string $relative): string
    {
        return Storage::disk(config()->string('filesystems.files_disk'))->path($relative);
    }

    /** La carpeta de un paquete, con lo que trae ya descomprimido. */
    public static function folder(string $tenant, string $directory): string
    {
        return "$tenant/scorm/$directory";
    }

    public static function zip(string $tenant, string $directory): string
    {
        return "$tenant/scorm/$directory.zip";
    }

    /** Lo que va llegando de una subida. Lleva a la persona: nadie sigue la de otra. */
    public static function part(string $tenant, string $person, string $upload): string
    {
        return "$tenant/scorm-partes/{$person}_$upload";
    }
}
