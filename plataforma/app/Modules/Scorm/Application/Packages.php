<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Application;

use App\Modules\Files\Application\Contracts\PackageFiles;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Los paquetes de un curso, para quien lo arma. Quien llama ya comprobó que puede editarlo. */
final readonly class Packages
{
    public const int MAX_ZIP = 200 * 1024 * 1024;

    public function __construct(private TenantContext $context, private PackageFiles $files) {}

    public static function offered(): bool
    {
        return config()->string('tenancy.content_url') !== '';
    }

    /**
     * Un trozo más del archivo. Así un paquete grande no depende de lo que deja pasar cada servidor de por medio,
     * y si se corta la conexión se sigue desde donde quedó.
     *
     * @return int cuánto se recibió hasta ahora
     */
    public function receive(string $upload, int $offset, int $size, UploadedFile $part): int
    {
        if ($size > self::MAX_ZIP || $offset + (int) $part->getSize() > $size) {
            throw ValidationException::withMessages(['file' => 'El paquete puede pesar hasta 200 MB. Los videos grandes ponlos aparte, como un Video.']);
        }
        if ($offset === 0) {
            $this->files->check($size);
        }
        $path = $this->part($upload);
        $disk = PackageDisk::disk();
        $disk->makeDirectory(dirname($path));
        $file = fopen(PackageDisk::path($path), 'cb') ?: abort(500);
        try {
            // Dos trozos a la vez se escriben uno después del otro
            flock($file, LOCK_EX);
            $have = (int) (fstat($file)['size'] ?? 0);
            if ($offset > 0 && $offset !== $have) {
                return $have;
            }
            ftruncate($file, max(0, $offset));
            fseek($file, $offset);
            $in = fopen($part->getPathname(), 'rb') ?: abort(500);
            $written = (int) stream_copy_to_stream($in, $file);
            fclose($in);

            return $offset + $written;
        } finally {
            fclose($file);
        }
    }

    /**
     * Ya llegó entero: se guarda y pasa a revisión.
     *
     * @return array<string, mixed>
     */
    public function store(string $courseId, string $upload, string $name, int $size): array
    {
        $part = $this->part($upload);
        $path = PackageDisk::path($part);
        if (! is_file($path) || filesize($path) !== $size) {
            throw ValidationException::withMessages(['file' => 'No llegó completo. Vuelve a subirlo.']);
        }
        if (file_get_contents($path, length: 4) !== "PK\x03\x04") {
            PackageDisk::disk()->delete($part);
            throw ValidationException::withMessages(['file' => 'Sube el paquete en un archivo .zip, tal como lo exporta tu programa.']);
        }
        $this->files->check($size);
        $tenant = (string) $this->context->tenantId();
        [$id, $directory] = [(string) Str::uuid7(), (string) Str::uuid7()];
        $zip = PackageDisk::zip($tenant, $directory);
        PackageDisk::disk()->move($part, $zip);
        $name = Str::limit(trim((string) preg_replace('/[\x00-\x1F\x7F\/\\\\]+/u', ' ', $name)), 200, '') ?: 'paquete.zip';
        DB::transaction(function () use ($courseId, $tenant, $id, $directory, $zip, $name, $size): void {
            DB::table('scorm_packages')->insert(['id' => $id, 'tenant_id' => $tenant, 'course_id' => $courseId, 'directory' => $directory,
                'file_id' => $this->files->register($zip, $name, $size, 'scorm'), 'uploaded_by' => $this->context->userId()]);
            DB::afterCommit(fn () => UnpackPackage::dispatch($tenant, $id)->onConnection(config()->string('queue.long')));
        });

        return $this->show([$id])[$id];
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, array<string, mixed>>
     */
    public function show(array $ids): array
    {
        return DB::table('scorm_packages as p')->join('files as f', 'f.id', '=', 'p.file_id')->whereIn('p.id', $ids)
            ->get(['p.id', 'p.course_id', 'p.status', 'p.problem', 'p.version', 'p.title', 'p.lessons', 'p.mastery_percent', 'p.created_at', 'f.original_name'])
            ->mapWithKeys(fn (stdClass $p): array => [$p->id => ['id' => $p->id, 'name' => $p->original_name, 'status' => $p->status, 'problem' => $p->problem, 'version' => $p->version,
                'title' => $p->title, 'lessons' => $p->lessons, 'mastery' => $p->mastery_percent === null ? null : (float) $p->mastery_percent, 'at' => $p->created_at]])->all();
    }

    /** El mismo paquete en otro curso: otra fila, la misma carpeta. */
    public function copyTo(string $packageId, string $courseId): string
    {
        $row = DB::table('scorm_packages')->where('id', $packageId)->sole();
        $id = (string) Str::uuid7();
        DB::table('scorm_packages')->insert([...(array) $row, 'id' => $id, 'course_id' => $courseId, 'uploaded_by' => $this->context->userId(), 'created_at' => now()]);

        return $id;
    }

    private function part(string $upload): string
    {
        return PackageDisk::part((string) $this->context->tenantId(), (string) $this->context->userId(), $upload);
    }
}
