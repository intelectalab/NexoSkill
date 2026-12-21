<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Files\Application\Contracts\AudioStore;
use App\Modules\Files\Domain\FileKind;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

final readonly class StoreAudio implements AudioStore
{
    public function __construct(private TenantContext $context, private StoreUpload $store) {}

    public function storeRecording(UploadedFile $upload): string
    {
        return DB::transaction(fn (): string => ($this->store)($upload, FileKind::Audio, self::RECORDING)['id']);
    }

    public function find(string $fileId): ?array
    {
        // Con permiso de servidor: quien llama decide después si esta persona puede oírlo
        $row = $this->context->elevate(fn () => DB::table('files')->where('id', $fileId)->whereIn('purpose', [self::RECORDING, self::QUESTION])
            ->first(['purpose', 'uploaded_by', 'scan_status']));

        return $row === null ? null : ['purpose' => $row->purpose, 'uploaded_by' => $row->uploaded_by, 'status' => $row->scan_status];
    }
}
