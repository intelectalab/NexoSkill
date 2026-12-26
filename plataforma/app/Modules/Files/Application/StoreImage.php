<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Files\Domain\FileKind;
use App\Shared\Tenancy\TenantContext;
use GdImage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final readonly class StoreImage implements ImageStore
{
    private const string PICTURE = 'picture';

    public function __construct(private TenantContext $context, private UploadQuota $quota) {}

    public function storeLogo(UploadedFile $upload): string
    {
        return $this->store(self::shrink($upload, 512, 'logo'), 'logo', 'public');
    }

    public function storeEntrancePhoto(UploadedFile $upload): string
    {
        return $this->store(self::shrink($upload, 1600, 'photo'), 'entrance', 'public');
    }

    public function storeWelcomePhoto(UploadedFile $upload): string
    {
        return $this->store(self::shrink($upload, 1600, 'photo'), 'welcome', 'private');
    }

    public function storePicture(UploadedFile $upload): array
    {
        $image = self::shrink($upload, 1600, 'file');

        return ['id' => $this->store($image, self::PICTURE, 'private'), 'ratio' => max(0.001, round(imagesx($image) / imagesy($image), 3))];
    }

    /**
     * La foto de una tarea, con tamaño para leer la letra a mano.
     *
     * @return array{id: string, name: string, size: int, mime: string, status: string}
     */
    public function storePhoto(UploadedFile $upload, string $purpose, int $maxSide = 2400): array
    {
        $name = Str::limit(trim((string) preg_replace('/[\x00-\x1F\x7F\/\\\\]+/u', ' ', pathinfo($upload->getClientOriginalName(), PATHINFO_FILENAME))), 190, '') ?: 'foto';
        $id = $this->store(self::shrink($upload, $maxSide, 'file'), $purpose, 'private', "$name.webp");

        return ['id' => $id, 'name' => "$name.webp", 'size' => (int) $this->context->elevate(fn () => DB::table('files')->where('id', $id)->value('size_bytes')), 'mime' => 'image/webp', 'status' => 'CLEAN'];
    }

    public function forgetPictures(array $fileIds): void
    {
        $tenant = (string) $this->context->tenantId();
        Storage::disk(config()->string('filesystems.files_disk'))->delete(array_map(fn (string $id): string => "$tenant/".self::PICTURE."/$id.webp", $fileIds));
    }

    public function pictureContent(string $fileId): ?string
    {
        $file = DB::table('files')->where('id', $fileId)->where('purpose', self::PICTURE)->first(['disk', 'path']);

        return $file === null ? null : Storage::disk($file->disk)->get($file->path);
    }

    public function deletePicture(string $fileId): void
    {
        $this->context->elevate(function () use ($fileId): void {
            $file = DB::table('files')->where('id', $fileId)->where('purpose', self::PICTURE)->first(['disk', 'path']);
            if ($file !== null) {
                DB::table('files')->where('id', $fileId)->delete();
                DB::afterCommit(fn () => Storage::disk($file->disk)->delete($file->path));
            }
        });
    }

    public function blank(array $fileIds): void
    {
        $image = imagecreatetruecolor(640, 400);
        imagefill($image, 0, 0, (int) imagecolorallocate($image, 236, 238, 240));
        $text = 'Imagen retirada';
        imagestring($image, 5, (int) ((640 - imagefontwidth(5) * strlen($text)) / 2), 192, $text, (int) imagecolorallocate($image, 70, 80, 90));
        $webp = self::encode($image);
        $this->context->elevate(function () use ($fileIds, $webp): void {
            $sums = DB::table('files')->whereIn('id', $fileIds)->pluck('checksum');
            // Una copia en un texto tiene el mismo contenido
            $files = DB::table('files')->where('tenant_id', $this->context->tenantId())->where('mime_type', 'image/webp')->whereIn('checksum', $sums);
            $places = (clone $files)->get(['disk', 'path']);
            $files->update(['checksum' => hash('sha256', $webp), 'size_bytes' => strlen($webp)]);
            DB::afterCommit(function () use ($places, $webp): void {
                foreach ($places as $place) {
                    Storage::disk($place->disk)->put($place->path, $webp);
                }
            });
        });
    }

    public function toWebp(UploadedFile $upload, int $maxSide, string $field): string
    {
        return self::encode(self::shrink($upload, $maxSide, $field));
    }

    private static function encode(GdImage $image): string
    {
        ob_start();
        imagewebp($image, null, 85);

        return (string) ob_get_clean();
    }

    private function store(GdImage $image, string $purpose, string $visibility, ?string $name = null): string
    {
        $webp = self::encode($image);
        $this->quota->check(strlen($webp), ['logo' => 'logo', 'entrance' => 'photo', 'welcome' => 'photo'][$purpose] ?? 'file');

        $id = (string) Str::uuid7();
        $tenant = (string) $this->context->tenantId();
        $path = "$tenant/$purpose/$id.webp";
        $disk = config()->string('filesystems.files_disk');
        Storage::disk($disk)->put($path, $webp);

        // Lo escribió el propio servidor al rehacer la imagen: no hay nada que revisar.
        $this->context->elevate(fn () => DB::table('files')->insert([
            'id' => $id, 'tenant_id' => $tenant, 'purpose' => $purpose, 'visibility' => $visibility, 'disk' => $disk, 'path' => $path,
            'original_name' => $name ?? "$purpose.webp", 'mime_type' => 'image/webp', 'size_bytes' => strlen($webp), 'checksum' => hash('sha256', $webp),
            'scan_status' => 'CLEAN', 'uploaded_by' => $this->context->userId(),
        ]));

        return $id;
    }

    private static function shrink(UploadedFile $upload, int $maxSide, string $field): GdImage
    {
        $mime = (string) (new \finfo(FILEINFO_MIME_TYPE))->file($upload->getPathname());
        $size = isset(FileKind::Image->types()[$mime]) ? @getimagesize($upload->getPathname()) : false;
        // Antes de abrirla: una imagen chica que dice medir 50 000 px agotaría la memoria
        $image = $size !== false && $size[0] * $size[1] <= 25_000_000 ? @imagecreatefromstring((string) file_get_contents($upload->getPathname())) : false;

        if (! $image instanceof GdImage) {
            throw ValidationException::withMessages([$field => 'Sube una imagen PNG, JPG o WebP.']);
        }

        [$width, $height] = [imagesx($image), imagesy($image)];
        $scale = min(1, $maxSide / max($width, $height));
        $out = imagecreatetruecolor(max(1, (int) round($width * $scale)), max(1, (int) round($height * $scale)));
        imagealphablending($out, false);
        imagesavealpha($out, true);
        imagecopyresampled($out, $image, 0, 0, 0, 0, imagesx($out), imagesy($out), $width, $height);

        // El celular guarda la foto echada y anota cómo girarla. Al rehacerla se pierde esa nota: se gira de verdad
        $turn = $mime === 'image/jpeg' ? [3 => 180, 6 => -90, 8 => 90][(@exif_read_data($upload->getPathname()) ?: [])['Orientation'] ?? 1] ?? 0 : 0;

        return $turn === 0 ? $out : (imagerotate($out, $turn, 0) ?: $out);
    }
}
