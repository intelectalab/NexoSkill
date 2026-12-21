<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Files\Infrastructure\VirusScanner;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

/** Hasta que pasa por aquí, un archivo no se entrega a nadie. Uno infectado se borra del disco. */
final class ScanFile implements ShouldQueue
{
    use Queueable;

    public int $tries = 20;

    /** @return list<int> */
    public function backoff(): array
    {
        return [10, 30, 60, 120, 300];
    }

    public function __construct(private readonly string $tenantId, private readonly string $fileId) {}

    public function handle(TenantContext $context, VirusScanner $scanner): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(function () use ($scanner): void {
            $file = DB::table('files')->where('id', $this->fileId)->where('scan_status', 'PENDING')->first(['disk', 'path']);

            if ($file === null) {
                return;
            }

            $disk = Storage::disk($file->disk);
            $clean = $scanner->isClean($disk->path($file->path));

            if (! $clean) {
                $disk->delete($file->path);
                Log::warning('Archivo infectado', ['tenant' => $this->tenantId, 'file' => $this->fileId]);
            }

            DB::table('files')->where('id', $this->fileId)->update(['scan_status' => $clean ? 'CLEAN' : 'INFECTED']);
        }));
    }
}
