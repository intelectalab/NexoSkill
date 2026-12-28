<?php

declare(strict_types=1);

namespace App\Modules\Files\Infrastructure;

use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\StoreAudio;
use App\Shared\Tenancy\TenantContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Symfony\Component\HttpFoundation\Response;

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

    public function viewLink(string $fileId, string $personId): string
    {
        return self::link($fileId, $personId, now()->addMinutes(10), ['view' => 1]);
    }

    public function textLink(string $fileId, string $personId): string
    {
        return URL::temporarySignedRoute('files.text', now()->addMinutes(10), ['file' => $fileId, 'person' => $personId], absolute: false);
    }

    public function pictureLink(string $fileId, string $personId): string
    {
        return self::link($fileId, $personId, now()->startOfHour()->addHours(5));
    }

    public function openPicture(string $fileId): ?Response
    {
        $row = $this->context->elevate(fn () => DB::table('files')->where('id', $fileId)->where('mime_type', 'image/webp')->where('scan_status', 'CLEAN')->first(['disk', 'path']));

        return $row === null ? null : Storage::disk($row->disk)->response($row->path, 'imagen.webp', ['Content-Type' => 'image/webp', 'Cache-Control' => 'public, max-age=300', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function openMedia(string $fileId): ?Response
    {
        $row = $this->context->elevate(fn () => DB::table('files')->where('id', $fileId)->where('scan_status', 'CLEAN')->first(['disk', 'path', 'mime_type']));

        return $row === null || preg_match('#^(image|audio)/#', $row->mime_type) !== 1 ? null : Storage::disk($row->disk)->response($row->path, 'archivo', ['Content-Type' => $row->mime_type, 'Cache-Control' => 'private, max-age=600', 'X-Content-Type-Options' => 'nosniff', 'Content-Security-Policy' => "default-src 'none'; sandbox"]);
    }

    /** @param array<string, int> $more */
    private static function link(string $fileId, string $personId, CarbonInterface $until, array $more = []): string
    {
        // Relativo: la dirección de la institución la pone el navegador. La firma cubre el archivo, la persona y el plazo.
        return URL::temporarySignedRoute('files.download', $until, ['file' => $fileId, 'person' => $personId, ...$more], absolute: false);
    }
}
