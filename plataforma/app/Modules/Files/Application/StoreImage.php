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
    private const int MAX_SIDE = 512;

    public function __construct(private TenantContext $context) {}

    public function storeLogo(UploadedFile $upload): string
    {
        $mime = (string) (new \finfo(FILEINFO_MIME_TYPE))->file($upload->getPathname());
        $size = isset(FileKind::Image->types()[$mime]) ? @getimagesize($upload->getPathname()) : false;
        // Antes de abrirla: una imagen chica que dice medir 50 000 px agotaría la memoria
        $image = $size !== false && $size[0] * $size[1] <= 25_000_000 ? @imagecreatefromstring((string) file_get_contents($upload->getPathname())) : false;

        if (! $image instanceof GdImage) {
            throw ValidationException::withMessages(['logo' => 'Sube una imagen PNG, JPG o WebP.']);
        }

        $webp = self::encode($image);
        $id = (string) Str::uuid7();
        $tenant = (string) $this->context->tenantId();
        $path = "$tenant/logo/$id.webp";
        $disk = config()->string('filesystems.files_disk');
        Storage::disk($disk)->put($path, $webp);

        // Lo escribió el propio servidor al rehacer la imagen: no hay nada que revisar.
        $this->context->elevate(fn () => DB::table('files')->insert([
            'id' => $id, 'tenant_id' => $tenant, 'purpose' => 'logo', 'visibility' => 'public', 'disk' => $disk, 'path' => $path,
            'original_name' => 'logo.webp', 'mime_type' => 'image/webp', 'size_bytes' => strlen($webp), 'checksum' => hash('sha256', $webp),
            'scan_status' => 'CLEAN', 'uploaded_by' => $this->context->userId(),
        ]));

        return $id;
    }

    private static function encode(GdImage $image): string
    {
        [$width, $height] = [imagesx($image), imagesy($image)];
        $scale = min(1, self::MAX_SIDE / max($width, $height));
        $out = imagecreatetruecolor(max(1, (int) round($width * $scale)), max(1, (int) round($height * $scale)));
        imagealphablending($out, false);
        imagesavealpha($out, true);
        imagecopyresampled($out, $image, 0, 0, 0, 0, imagesx($out), imagesy($out), $width, $height);

        ob_start();
        imagewebp($out, null, 85);

        return (string) ob_get_clean();
    }
}
