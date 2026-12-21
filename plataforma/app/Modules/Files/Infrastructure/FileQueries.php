<?php

declare(strict_types=1);

namespace App\Modules\Files\Infrastructure;

use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\StoreAudio;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;

final readonly class FileQueries implements FileCatalog
{
    public function __construct(private TenantContext $context) {}

    public function describe(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        // Con permiso de servidor: quien pregunta ya está autorizado por el módulo que llama.
        return $this->context->elevate(fn (): array => DB::table('files')->whereIn('id', $ids)
            // La voz de un alumno no es material de curso
            ->where('purpose', '<>', StoreAudio::RECORDING)
            ->get(['id', 'original_name', 'size_bytes', 'mime_type', 'scan_status'])
            ->mapWithKeys(fn (object $f): array => [$f->id => [
                'id' => $f->id, 'name' => $f->original_name, 'size' => (int) $f->size_bytes, 'mime' => $f->mime_type, 'status' => $f->scan_status,
            ]])->all());
    }

    public function temporaryLink(string $fileId, string $personId): string
    {
        // Relativo: la dirección de la institución la pone el navegador. La firma cubre el archivo, la persona y el plazo.
        return URL::temporarySignedRoute('files.download', now()->addMinutes(10), ['file' => $fileId, 'person' => $personId], absolute: false);
    }
}
