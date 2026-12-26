<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Files\Application\Contracts\PackageFiles;
use App\Modules\Files\Infrastructure\VirusScanner;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

final readonly class StorePackage implements PackageFiles
{
    public function __construct(private TenantContext $context, private UploadQuota $quota, private VirusScanner $scanner) {}

    public function check(int $bytes): void
    {
        $this->quota->check($bytes);
    }

    public function register(string $path, string $name, int $bytes, string $purpose): string
    {
        $id = (string) Str::uuid7();
        $disk = config()->string('filesystems.files_disk');
        DB::table('files')->insert([
            'id' => $id, 'tenant_id' => $this->context->tenantId(), 'purpose' => $purpose, 'visibility' => 'private', 'disk' => $disk, 'path' => $path,
            'original_name' => $name, 'mime_type' => 'application/zip', 'size_bytes' => $bytes,
            'checksum' => (string) hash_file('sha256', Storage::disk($disk)->path($path)), 'uploaded_by' => $this->context->userId(),
        ]);

        return $id;
    }

    public function settle(string $id, bool $clean, int $bytes): void
    {
        $this->context->elevate(fn () => DB::table('files')->where('id', $id)->update(['scan_status' => $clean ? 'CLEAN' : 'INFECTED', 'size_bytes' => $bytes]));
    }

    public function forget(string $id): void
    {
        $this->context->elevate(fn () => DB::table('files')->where('id', $id)->delete());
    }

    public function isClean(string $path): bool
    {
        return $this->scanner->isClean($path);
    }
}
