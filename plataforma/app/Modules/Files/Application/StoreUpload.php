<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Files\Domain\FileKind;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Guarda lo que sube alguien, con un nombre que no es el suyo, y lo manda al antivirus. */
final readonly class StoreUpload
{
    public function __construct(private TenantContext $context, private UploadQuota $quota) {}

    /** @return array{id: string, name: string, size: int, mime: string, status: string} */
    public function __invoke(UploadedFile $upload, FileKind $kind, string $purpose, string $visibility = 'private'): array
    {
        // El tipo real, leído del contenido: un .exe renombrado a .pdf no pasa.
        $mime = (string) (new \finfo(FILEINFO_MIME_TYPE))->file($upload->getPathname());
        $extension = $kind->types()[$mime] ?? null;

        if ($extension === null) {
            throw ValidationException::withMessages(['file' => self::allowed($kind)]);
        }

        $this->quota->check((int) $upload->getSize());
        $mime = $kind->servedAs($mime);
        $id = (string) Str::uuid7();
        $tenant = (string) $this->context->tenantId();
        $path = "$tenant/".now()->format('Y/m')."/$id.$extension";
        $disk = config()->string('filesystems.files_disk');
        Storage::disk($disk)->putFileAs(dirname($path), $upload, basename($path));

        $name = Str::limit(trim((string) preg_replace('/[\x00-\x1F\x7F\/\\\\]+/u', ' ', $upload->getClientOriginalName())), 200, '') ?: "archivo.$extension";
        $row = [
            'id' => $id, 'tenant_id' => $tenant, 'purpose' => $purpose, 'visibility' => $visibility, 'disk' => $disk, 'path' => $path,
            'original_name' => $name, 'mime_type' => $mime, 'size_bytes' => $upload->getSize(),
            'checksum' => (string) hash_file('sha256', $upload->getPathname()), 'uploaded_by' => $this->context->userId(),
        ];

        DB::table('files')->insert($row);
        DB::afterCommit(fn () => ScanFile::dispatch($tenant, $id));

        return ['id' => $id, 'name' => $name, 'size' => (int) $row['size_bytes'], 'mime' => $mime, 'status' => 'PENDING'];
    }

    public static function allowed(FileKind $kind): string
    {
        $list = implode(', ', array_unique(array_values($kind->types())));

        return "Ese tipo de archivo no se acepta. Sube uno de estos: $list.";
    }
}
