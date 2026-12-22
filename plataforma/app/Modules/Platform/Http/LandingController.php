<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Platform\Domain\Landing;
use App\Modules\Platform\Infrastructure\LandingStore;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

/** La portada: la ve cualquiera y la cambia solo el equipo de NexoSkill. */
final readonly class LandingController
{
    public function __construct(private LandingStore $store) {}

    public function show(): JsonResponse
    {
        $image = $this->store->imagePath();

        return new JsonResponse(['data' => [
            ...$this->store->content(),
            // Cambia con cada imagen nueva: el navegador no muestra una guardada de antes
            'image' => $image === null ? null : '/api/v1/landing/image?v='.basename($image, '.webp'),
            'institutions' => $this->store->institutions(),
        ]]);
    }

    public function image(): Response
    {
        $path = $this->store->imagePath();
        abort_if($path === null, 404);

        return Storage::disk(config()->string('filesystems.files_disk'))->response($path, 'portada.webp', [
            'Content-Type' => 'image/webp', 'Cache-Control' => 'public, max-age=86400', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $request->merge(['color' => mb_strtolower($request->string('color')->value())]);
        $clean = $request->validate([
            'title' => ['required', 'string', 'max:90'],
            'subtitle' => ['nullable', 'string', 'max:300'],
            'notice' => ['nullable', 'string', 'max:200'],
            'color' => ['required', 'regex:/^#[0-9a-f]{6}$/D'],
            'features_title' => ['nullable', 'string', 'max:90'],
            'features' => ['present', 'list', 'max:'.Landing::MAX_FEATURES],
            'features.*.title' => ['required', 'string', 'max:60'],
            'features.*.text' => ['nullable', 'string', 'max:240'],
            'contact_email' => ['nullable', 'string', 'email', 'max:254'],
            'contact_phone' => ['nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D'],
        ], [
            'title.required' => 'Escribe el título.',
            'title.max' => 'El título admite hasta 90 letras.',
            'subtitle.*' => 'Admite hasta 300 letras.',
            'notice.*' => 'Admite hasta 200 letras.',
            'color.*' => 'Elige un color.',
            'features_title.*' => 'Admite hasta 90 letras.',
            'features.*.title.required' => 'Escribe el título de este bloque o quítalo.',
            'features.*.title.*' => 'Admite hasta 60 letras.',
            'features.*.text.*' => 'Admite hasta 240 letras.',
            'features.*' => 'Admite hasta '.Landing::MAX_FEATURES.' bloques.',
            'contact_email.*' => 'Escribe un correo válido.',
            'contact_phone.*' => 'Escribe un teléfono válido, de hasta 20 números.',
        ]);

        /** @var list<array{title: string, text?: string|null}> $features */
        $features = $clean['features'];
        $content = ['features' => array_map(fn (array $f): array => ['title' => $f['title'], 'text' => $f['text'] ?? null], $features)];
        foreach (array_keys(Landing::DEFAULT) as $key) {
            $content[$key] ??= $clean[$key] ?? null;
        }
        $this->store->save($content, self::adminId($request));

        return $this->show();
    }

    public function storeImage(Request $request, ImageStore $images): JsonResponse
    {
        $request->validate(['image' => ['required', 'file', 'max:10240']], ['image.*' => 'Sube una imagen de hasta 10 MB.']);
        $upload = $request->file('image');
        assert($upload instanceof UploadedFile);
        $this->store->saveImage($images->toWebp($upload, 1600, 'image'), self::adminId($request));

        return $this->show();
    }

    public function removeImage(Request $request): JsonResponse
    {
        $this->store->saveImage(null, self::adminId($request));

        return $this->show();
    }

    private static function adminId(Request $request): string
    {
        $admin = $request->user('platform');
        abort_unless($admin instanceof PlatformAdmin, 401);

        return $admin->id;
    }
}
