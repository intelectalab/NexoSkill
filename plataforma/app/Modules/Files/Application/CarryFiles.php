<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Files\Application\Contracts\FileParcels;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use stdClass;

final readonly class CarryFiles implements FileParcels
{
    public function __construct(private TenantContext $context, private UploadQuota $quota) {}

    public function pack(array $ids): array
    {
        return $ids === [] ? [] : array_values($this->context->elevate(fn () => DB::table('files')->whereIn('id', $ids)->where('scan_status', 'CLEAN')
            // La voz de un alumno no es material de curso
            ->whereNotIn('purpose', [StoreAudio::RECORDING])->get())->map(fn (stdClass $f): array => (array) $f)->all());
    }

    public function unpack(array $files, string $owner, callable $newId): array
    {
        $there = $this->context->elevate(fn (): array => DB::table('files')->whereIn('id', array_map(fn (array $f): string => $newId((string) $f['id']), $files))->pluck('id')->all());
        $files = array_filter($files, fn (array $f): bool => ! in_array($newId((string) $f['id']), $there, true));
        if ($files === []) {
            return [];
        }
        $this->quota->room((int) array_sum(array_column($files, 'size_bytes')));
        $tenant = (string) $this->context->tenantId();
        $disk = config()->string('filesystems.files_disk');
        $written = [];
        try {
            foreach ($files as $f) {
                $id = $newId((string) $f['id']);
                $path = "$tenant/".now()->format('Y/m')."/$id.".pathinfo((string) $f['path'], PATHINFO_EXTENSION);
                $from = Storage::disk((string) $f['disk'])->readStream((string) $f['path']);
                if ($from === null || ! Storage::disk($disk)->writeStream($path, $from)) {
                    throw new RuntimeException("No se pudo copiar el archivo {$f['id']}");
                }
                $written[] = $path;
                $this->context->elevate(fn () => DB::table('files')->insert([...$f, 'id' => $id, 'tenant_id' => $tenant, 'disk' => $disk, 'path' => $path, 'uploaded_by' => $owner, 'created_at' => now()]));
            }
        } catch (\Throwable $e) {
            $this->discard($written);

            throw $e;
        }

        return $written;
    }

    public function discard(array $paths): void
    {
        Storage::disk(config()->string('filesystems.files_disk'))->delete($paths);
    }
}
