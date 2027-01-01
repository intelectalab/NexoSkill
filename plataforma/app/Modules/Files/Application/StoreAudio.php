<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Files\Application\Contracts\AudioStore;
use App\Modules\Files\Domain\FileKind;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

final readonly class StoreAudio implements AudioStore
{
    private const array ALL = [self::RECORDING, self::QUESTION, self::QUESTION_VIDEO];

    public function __construct(private TenantContext $context, private StoreUpload $store) {}

    public function storeRecording(UploadedFile $upload): string
    {
        return DB::transaction(fn (): string => ($this->store)($upload, FileKind::Audio, self::RECORDING)['id']);
    }

    public function storeQuestionAudio(UploadedFile $upload): string
    {
        return $this->forQuestion($upload, FileKind::Audio, self::QUESTION);
    }

    public function storeQuestionVideo(UploadedFile $upload): string
    {
        return $this->forQuestion($upload, FileKind::Video, self::QUESTION_VIDEO);
    }

    private function forQuestion(UploadedFile $upload, FileKind $kind, string $purpose): string
    {
        $id = DB::transaction(fn (): string => ($this->store)($upload, $kind, $purpose)['id']);
        $file = $this->context->elevate(fn () => DB::table('files')->where('id', $id)->sole(['disk', 'path']));
        // Si lo que lo trajo no termina, su fila se deshace: el archivo también se va
        DB::afterRollBack(fn () => Storage::disk($file->disk)->delete($file->path));

        return $id;
    }

    public function content(string $fileId): ?string
    {
        $file = $this->context->elevate(fn () => DB::table('files')->where('id', $fileId)->whereIn('purpose', self::ALL)->first(['disk', 'path']));

        return $file === null ? null : Storage::disk($file->disk)->get($file->path);
    }

    public function find(string $fileId): ?array
    {
        // Con permiso de servidor: quien llama decide después si esta persona puede oírlo
        $row = $this->context->elevate(fn () => DB::table('files')->where('id', $fileId)->whereIn('purpose', self::ALL)
            ->first(['purpose', 'uploaded_by', 'scan_status', 'size_bytes']));

        return $row === null ? null : ['purpose' => $row->purpose, 'uploaded_by' => $row->uploaded_by, 'status' => $row->scan_status, 'size' => (int) $row->size_bytes];
    }
}
