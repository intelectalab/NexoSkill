<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Files\Application\Contracts\WorkStore;
use App\Modules\Files\Domain\FileKind;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final readonly class StoreWork implements WorkStore
{
    private const array GROUPS = [
        'application/pdf' => 'PDF',
        'image/jpeg' => 'IMAGE', 'image/png' => 'IMAGE', 'image/webp' => 'IMAGE',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'WORD',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'EXCEL',
        'application/zip' => 'ZIP',
    ];

    private const array NAMES = ['PDF' => 'PDF', 'IMAGE' => 'imágenes JPG, PNG o WebP', 'WORD' => 'Word (.docx)', 'EXCEL' => 'Excel (.xlsx)', 'ZIP' => 'ZIP'];

    public function __construct(private TenantContext $context, private StoreUpload $store, private StoreImage $images) {}

    public function storeWork(UploadedFile $upload, array $types, int $maxMegabytes, string $purpose = WorkStore::WORK): array
    {
        $size = (int) $upload->getSize();
        $group = self::GROUPS[(string) (new \finfo(FILEINFO_MIME_TYPE))->file($upload->getPathname())] ?? null;
        $problem = match (true) {
            $size === 0 => 'El archivo está vacío.',
            $size > $maxMegabytes * 1024 * 1024 => "El archivo pesa más de $maxMegabytes MB.",
            ! in_array($group, $types, true) => 'Ese tipo de archivo no se acepta aquí. Sube: '.implode(', ', array_map(fn (string $t): string => self::NAMES[$t] ?? $t, $types)).'.',
            default => null,
        };
        if ($problem !== null) {
            throw ValidationException::withMessages(['file' => $problem]);
        }

        return $group === 'IMAGE' ? $this->images->storePhoto($upload, $purpose)
            : DB::transaction(fn (): array => ($this->store)($upload, FileKind::Work, $purpose));
    }

    public function ownWork(array $ids, string $personId, string $purpose = WorkStore::WORK): array
    {
        /** @var list<string> */
        return $this->context->elevate(fn (): array => DB::table('files')->whereIn('id', $ids)->where('purpose', $purpose)->where('uploaded_by', $personId)
            ->where('scan_status', '<>', 'INFECTED')->pluck('id')->all());
    }
}
