<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Files\Domain\FileKind;
use App\Modules\Files\Infrastructure\VirusScanner;
use App\Shared\Security\OutsideWeb;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

final readonly class TextFileStore implements TextFiles
{
    private const int MAX_BROUGHT = 10 * 1024 * 1024;

    public function __construct(private TenantContext $context, private StoreUpload $uploads, private StoreImage $images, private VirusScanner $scanner) {}

    /**
     * @param  'image'|'file'|'audio'  $kind
     * @return array{id: string, name: string, status: string}
     */
    public function store(UploadedFile $upload, string $kind): array
    {
        $stored = $kind === 'image' ? $this->images->storePhoto($upload, self::PURPOSE, 1600)
            : DB::transaction(fn (): array => ($this->uploads)($upload, self::kindOf($kind), self::PURPOSE));

        return ['id' => $stored['id'], 'name' => $stored['name'], 'status' => $stored['status']];
    }

    /**
     * Copia una imagen de la biblioteca: si luego la borran de ahí, el texto la conserva.
     *
     * @return array{id: string, name: string, status: string}
     */
    public function copyPicture(string $fileId): array
    {
        return $this->context->elevate(function () use ($fileId): array {
            $from = DB::table('files')->where('id', $fileId)->where('purpose', 'picture')->where('scan_status', 'CLEAN')->first() ?? abort(404);
            $id = (string) Str::uuid7();
            $path = "{$this->context->tenantId()}/".self::PURPOSE."/$id.webp";
            Storage::disk($from->disk)->copy($from->path, $path);
            DB::table('files')->insert([...(array) $from, 'id' => $id, 'purpose' => self::PURPOSE, 'path' => $path, 'uploaded_by' => $this->context->userId(), 'created_at' => now()]);

            return ['id' => $id, 'name' => $from->original_name, 'status' => 'CLEAN'];
        });
    }

    public function has(string $fileId): bool
    {
        return $this->context->elevate(fn (): bool => DB::table('files')->where('id', $fileId)->where('purpose', self::PURPOSE)->where('scan_status', 'CLEAN')->exists());
    }

    public function share(array $fileIds): void
    {
        $this->context->elevate(fn () => DB::table('files')->whereIn('id', $fileIds)->where('purpose', self::PURPOSE)->where('mime_type', 'image/webp')->update(['visibility' => 'public']));
    }

    public function bring(string $url): ?string
    {
        $place = tempnam(sys_get_temp_dir(), 'img');
        if ($place === false) {
            return null;
        }
        try {
            $answer = OutsideWeb::to($url, self::MAX_BROUGHT)->accept('image/*')->withUserAgent(OutsideWeb::READER)->get($url);
            if (! $answer->successful()) {
                return null;
            }
            file_put_contents($place, $answer->body());

            // Se rehace entera, como cualquier foto que se sube
            return $this->images->storePhoto(new UploadedFile($place, 'imagen', test: true), self::PURPOSE, 1600)['id'];
        } catch (Throwable) {
            return null;
        } finally {
            unlink($place);
        }
    }

    public function open(string $fileId): ?Response
    {
        $row = $this->context->elevate(fn () => DB::table('files')->where('id', $fileId)->where('purpose', self::PURPOSE)->first(['disk', 'path', 'original_name', 'mime_type', 'scan_status']));

        return match (true) {
            $row === null => null,
            $row->scan_status !== 'CLEAN' => new JsonResponse(['code' => 'FILE_NOT_READY', 'message' => $row->scan_status === 'INFECTED'
                ? 'Este archivo tenía un virus y se eliminó.' : 'El archivo todavía se está revisando. Prueba en un minuto.'], 409),
            default => self::deliver(Storage::disk($row->disk), $row->path, $row->mime_type, $row->original_name),
        };
    }

    public function storeForSite(UploadedFile $upload, string $kind): array
    {
        $id = (string) Str::uuid();
        $name = Str::limit(trim((string) preg_replace('/[\x00-\x1F\x7F\/\\\\]+/u', ' ', $upload->getClientOriginalName())), 200, '') ?: 'archivo';
        if ($kind === 'image') {
            self::disk()->put("platform/text/$id.webp", $this->images->toWebp($upload, 1600, 'file'));

            return ['id' => "s-$id", 'name' => $name, 'status' => 'CLEAN'];
        }
        $type = self::kindOf($kind);
        $extension = $type->types()[(string) (new \finfo(FILEINFO_MIME_TYPE))->file($upload->getPathname())] ?? throw ValidationException::withMessages(['file' => StoreUpload::allowed($type)]);
        try {
            $clean = $this->scanner->isClean($upload->getPathname());
        } catch (Throwable $e) {
            report($e);
            throw ValidationException::withMessages(['file' => 'El antivirus no responde. Vuelve a intentarlo en un minuto.']);
        }
        if ($clean) {
            self::disk()->putFileAs('platform/text', $upload, "$id.$extension");
        }

        return ['id' => "s-$id", 'name' => $name, 'status' => $clean ? 'CLEAN' : 'INFECTED'];
    }

    public function openFromSite(string $id): ?Response
    {
        foreach ([FileKind::Image, FileKind::Document, FileKind::Audio] as $kind) {
            foreach ($kind === FileKind::Image ? ['image/webp' => 'webp'] : $kind->types() as $mime => $extension) {
                if (self::disk()->exists("platform/text/$id.$extension")) {
                    return self::deliver(self::disk(), "platform/text/$id.$extension", $kind->servedAs($mime), null);
                }
            }
        }

        return null;
    }

    /** Las imágenes y los audios se abren en la página; lo demás se descarga. */
    private static function deliver(Filesystem $disk, string $path, string $mime, ?string $name): Response
    {
        assert($disk instanceof FilesystemAdapter);
        $inline = str_starts_with($mime, 'audio/') || str_starts_with($mime, 'image/');

        return $disk->response($path, $name ?? basename($path), [
            'Content-Type' => $mime, 'X-Content-Type-Options' => 'nosniff', 'Content-Security-Policy' => "default-src 'none'; sandbox",
            'Cache-Control' => 'private, max-age=3600',
        ], $inline ? 'inline' : 'attachment');
    }

    private static function kindOf(string $kind): FileKind
    {
        return $kind === 'audio' ? FileKind::Audio : FileKind::Document;
    }

    private static function disk(): Filesystem
    {
        return Storage::disk(config()->string('filesystems.files_disk'));
    }
}
