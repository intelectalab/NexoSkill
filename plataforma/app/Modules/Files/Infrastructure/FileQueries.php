<?php

declare(strict_types=1);

namespace App\Modules\Files\Infrastructure;

use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\StoreAudio;
use App\Shared\Tenancy\TenantContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;

final readonly class FileQueries implements FileCatalog
{
    public function __construct(private TenantContext $context) {}

    public function describe(array $ids, ?string $purpose = null): array
    {
        if ($ids === []) {
            return [];
        }

        // Con permiso de servidor: quien pregunta ya está autorizado por el módulo que llama.
        return $this->context->elevate(fn (): array => DB::table('files')->whereIn('id', $ids)
            // La voz de un alumno no es material de curso
            ->where('purpose', '<>', StoreAudio::RECORDING)
            ->when($purpose !== null, fn ($q) => $q->where('purpose', $purpose))
            ->get(['id', 'original_name', 'size_bytes', 'mime_type', 'scan_status'])
            ->mapWithKeys(fn (object $f): array => [$f->id => [
                'id' => $f->id, 'name' => $f->original_name, 'size' => (int) $f->size_bytes, 'mime' => $f->mime_type, 'status' => $f->scan_status,
            ]])->all());
    }

    public function temporaryLink(string $fileId, string $personId): string
    {
        return self::link($fileId, $personId, now()->addMinutes(10));
    }

    public function pictureLink(string $fileId, string $personId): string
    {
        return self::link($fileId, $personId, now()->startOfHour()->addHours(5));
    }

    private static function link(string $fileId, string $personId, CarbonInterface $until): string
    {
        // Relativo: la dirección de la institución la pone el navegador. La firma cubre el archivo, la persona y el plazo.
        return URL::temporarySignedRoute('files.download', $until, ['file' => $fileId, 'person' => $personId], absolute: false);
    }
}
