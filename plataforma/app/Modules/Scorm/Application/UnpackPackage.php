<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Files\Application\Contracts\PackageFiles;
use App\Modules\Scorm\Domain\BadPackage;
use App\Modules\Scorm\Domain\Manifest;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;
use ZipArchive;

/** Descomprime un paquete, lo revisa archivo por archivo y lee con qué empieza. Hasta que pasa por aquí no se abre. */
final class UnpackPackage implements ShouldQueue
{
    use Queueable;

    private const int MAX_FILES = 10_000;

    private const int MAX_BYTES = 500 * 1024 * 1024;

    /** Más que esto no lo revisa el antivirus. */
    private const int MAX_FILE = 200 * 1024 * 1024;

    public int $tries = 4;

    public int $timeout = 850;

    /** @return list<int> */
    public function backoff(): array
    {
        return [60, 180, 300];
    }

    public function __construct(private readonly string $tenantId, private readonly string $packageId) {}

    public function handle(TenantContext $context, PackageFiles $files, Plan $plan): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(function () use ($files, $plan): void {
            $package = DB::table('scorm_packages')->where('id', $this->packageId)->where('status', 'CHECKING')->first(['directory', 'file_id', 'course_id']);
            if ($package === null) {
                return;
            }
            $folder = PackageDisk::folder($this->tenantId, $package->directory);
            $zip = PackageDisk::zip($this->tenantId, $package->directory);
            try {
                PackageDisk::disk()->deleteDirectory($folder); // lo que dejó un intento anterior
                [$manifest, $count, $bytes] = $this->unpack(PackageDisk::path($zip), PackageDisk::path($folder), $files);
                // Cuenta lo que ocupa descomprimido; el .zip ya estaba contado
                $plan->fits('STORAGE_MB', (int) ceil(max(0, $bytes - (int) filesize(PackageDisk::path($zip))) / 1048576)) || throw new BadPackage('Descomprimido no cabe en el espacio del plan de tu institución.');
                DB::table('scorm_packages')->where('id', $this->packageId)->update(['status' => 'READY', 'version' => $manifest->version, 'entry' => $manifest->entry, 'title' => $manifest->title,
                    'lessons' => min($manifest->lessons, 30_000), 'mastery_percent' => $manifest->mastery, 'launch_data' => $manifest->launchData, 'files_count' => $count]);
                $files->settle($package->file_id, true, $bytes);
                PackageDisk::disk()->delete($zip); // ya está descomprimido: guardarlo dos veces no sirve
            } catch (BadPackage $e) {
                PackageDisk::disk()->deleteDirectory($folder);
                PackageDisk::disk()->delete($zip);
                DB::table('scorm_packages')->where('id', $this->packageId)->update(['status' => 'REJECTED', 'problem' => $e->getMessage()]);
                // Lo rechazado ya no ocupa espacio
                $files->settle($package->file_id, false, 1);
                Log::info('Paquete SCORM rechazado', ['tenant' => $this->tenantId, 'package' => $this->packageId]);
            }
        }));
    }

    /** Se agotaron los intentos: que el docente no se quede esperando. */
    public function failed(?Throwable $e): void
    {
        $context = app(TenantContext::class);
        $context->runForTenant($this->tenantId, fn () => $context->elevate(function (): void {
            $package = DB::table('scorm_packages')->where('id', $this->packageId)->where('status', 'CHECKING')->first(['directory', 'file_id']);
            if ($package !== null) {
                PackageDisk::disk()->deleteDirectory(PackageDisk::folder($this->tenantId, $package->directory));
                PackageDisk::disk()->delete(PackageDisk::zip($this->tenantId, $package->directory));
                app(PackageFiles::class)->settle($package->file_id, false, 1);
                DB::table('scorm_packages')->where('id', $this->packageId)->update(['status' => 'REJECTED', 'problem' => 'No se pudo revisar. Vuelve a subirlo en unos minutos.']);
            }
        }));
    }

    /**
     * @return array{Manifest, int, int} el manifiesto, cuántos archivos y cuánto ocupan
     *
     * @throws BadPackage
     */
    private function unpack(string $path, string $folder, PackageFiles $files): array
    {
        $zip = new ZipArchive;
        if ($zip->open($path, ZipArchive::RDONLY) !== true) {
            throw new BadPackage('El archivo .zip está dañado. Vuelve a exportarlo y súbelo de nuevo.');
        }
        try {
            $names = self::names($zip);
            $root = self::root($names);
            $total = 0;
            foreach ($names as $index => $name) {
                if (! str_starts_with($name, $root)) {
                    continue;
                }
                $to = "$folder/".substr($name, strlen($root));
                is_dir(dirname($to)) || @mkdir(dirname($to), 0770, true) || is_dir(dirname($to)) || throw new BadPackage('Trae carpetas con nombres que se repiten. Vuelve a exportarlo.');
                $total += self::extract($zip, $index, $to, self::MAX_BYTES - $total);
                if (! $files->isClean($to)) {
                    throw new BadPackage('Tenía un virus y se eliminó.');
                }
            }
            $manifest = Manifest::read((string) file_get_contents("$folder/imsmanifest.xml", length: 5 * 1024 * 1024));
            if (! is_file("$folder/{$manifest->file()}")) {
                throw new BadPackage('Le falta el archivo con el que empieza. Vuelve a exportarlo desde tu programa.');
            }

            return [$manifest, count($names), max(1, $total)];
        } finally {
            $zip->close();
        }
    }

    /**
     * @return array<int, string> por su lugar en el .zip, sin carpetas ni lo que agrega la Mac
     *
     * @throws BadPackage
     */
    private static function names(ZipArchive $zip): array
    {
        if ($zip->numFiles > self::MAX_FILES) {
            throw new BadPackage('Trae más de 10 000 archivos.');
        }
        $names = [];
        $total = 0;
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $stat = $zip->statIndex($i) ?: throw new BadPackage('El archivo .zip está dañado. Vuelve a exportarlo y súbelo de nuevo.');
            $name = str_replace('\\', '/', $stat['name']);
            if ($zip->getExternalAttributesIndex($i, $system, $attributes) && $system === ZipArchive::OPSYS_UNIX && (($attributes >> 16) & 0170000) === 0120000) {
                throw new BadPackage('Trae accesos directos a otros archivos, y eso no se admite.');
            }
            if (str_starts_with($name, '/') || preg_match('#(^|/)\.\.(/|$)|[\x00-\x1F]|^[a-z]:#i', $name) === 1 || strlen($name) > 500) {
                throw new BadPackage('Trae archivos con nombres que no se admiten.');
            }
            if ($stat['encryption_method'] !== 0) {
                throw new BadPackage('Está protegido con contraseña. Quítasela y súbelo de nuevo.');
            }
            if (str_ends_with($name, '/') || str_starts_with($name, '__MACOSX/') || basename($name) === '.DS_Store') {
                continue;
            }
            $total += $stat['size'];
            $names[$i] = $name;
        }
        if ($total > self::MAX_BYTES) {
            throw new BadPackage('Descomprimido ocupa más de 500 MB. Los videos grandes ponlos aparte, como un Video.');
        }

        return $names;
    }

    /**
     * Muchos comprimen la carpeta en lugar de lo que lleva dentro: también se acepta.
     *
     * @param  array<int, string>  $names
     */
    private static function root(array $names): string
    {
        if (in_array('imsmanifest.xml', $names, true)) {
            return '';
        }
        $found = array_values(array_filter($names, fn (string $n): bool => preg_match('#^[^/]+/imsmanifest\.xml$#D', $n) === 1));

        return count($found) === 1 ? dirname($found[0]).'/'
            : throw new BadPackage('No es un paquete SCORM: no trae el archivo imsmanifest.xml. Expórtalo como SCORM 1.2 o 2004.');
    }

    /** Cuenta lo que de verdad sale: el .zip puede mentir sobre su tamaño. */
    private static function extract(ZipArchive $zip, int $index, string $to, int $left): int
    {
        $in = $zip->getStreamIndex($index) ?: throw new BadPackage('El archivo .zip está dañado. Vuelve a exportarlo y súbelo de nuevo.');
        $out = @fopen($to, 'xb') ?: throw new BadPackage('Trae archivos con nombres que se repiten. Vuelve a exportarlo.');
        try {
            $bytes = 0;
            while (! feof($in)) {
                $chunk = fread($in, 1024 * 1024);
                if ($chunk === false) {
                    throw new BadPackage('El archivo .zip está dañado. Vuelve a exportarlo y súbelo de nuevo.');
                }
                $bytes += strlen($chunk);
                if ($bytes > $left) {
                    throw new BadPackage('Descomprimido ocupa más de 500 MB. Los videos grandes ponlos aparte, como un Video.');
                }
                if ($bytes > self::MAX_FILE) {
                    throw new BadPackage('Trae un archivo de más de 200 MB. Los videos grandes ponlos aparte, como un Video.');
                }
                fwrite($out, $chunk);
            }

            return $bytes;
        } finally {
            fclose($in);
            fclose($out);
        }
    }
}
