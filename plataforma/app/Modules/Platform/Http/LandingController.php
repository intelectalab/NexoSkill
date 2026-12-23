<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Platform\Domain\Landing;
use App\Modules\Platform\Infrastructure\LandingStore;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\PostStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

/** La portada: la ve cualquiera y la cambia solo el equipo de NexoSkill. */
final readonly class LandingController
{
    public function __construct(private LandingStore $store, private PostStore $posts) {}

    public function show(): JsonResponse
    {
        $image = $this->store->imagePath();

        return new JsonResponse(['data' => [
            ...$this->store->content(),
            // Cambia con cada imagen nueva: el navegador no muestra una guardada de antes
            'image' => $image === null ? null : '/api/v1/landing/image?v='.basename($image, '.webp'),
            'institutions' => $this->store->institutions(),
            'posts' => $this->posts->published(3),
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
        $clean = $request->validate([
            'title' => ['required', 'string', 'max:90'],
            'subtitle' => ['nullable', 'string', 'max:300'],
            'notice' => ['nullable', 'string', 'max:200'],
            'features_title' => ['nullable', 'string', 'max:90'],
            'features' => ['present', 'list', 'max:'.Landing::MAX_FEATURES],
            'features.*.title' => ['required', 'string', 'max:60'],
            'features.*.text' => ['nullable', 'string', 'max:240'],
            'plans' => ['sometimes', 'list', 'max:'.Landing::MAX_PLANS],
            'plans.*.title' => ['required', 'string', 'max:60'],
            'plans.*.price' => ['required', 'string', 'max:60'],
            'plans.*.text' => ['nullable', 'string', 'max:400'],
            'questions' => ['sometimes', 'list', 'max:'.Landing::MAX_QUESTIONS],
            'questions.*.title' => ['required', 'string', 'max:160'],
            'questions.*.text' => ['required', 'string', 'max:800'],
            'quotes' => ['sometimes', 'list', 'max:'.Landing::MAX_QUOTES],
            'quotes.*.title' => ['required', 'string', 'max:120'],
            'quotes.*.text' => ['required', 'string', 'max:400'],
            'form' => ['sometimes', 'boolean'],
            'contact_email' => ['nullable', 'string', 'email', 'max:254'],
            'contact_phone' => ['nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D'],
        ], [
            'title.required' => 'Escribe el título.',
            'title.max' => 'El título admite hasta 90 letras.',
            'subtitle.*' => 'Admite hasta 300 letras.',
            'notice.*' => 'Admite hasta 200 letras.',
            'features_title.*' => 'Admite hasta 90 letras.',
            'features.*.title.required' => 'Escribe el título de este bloque o quítalo.',
            'features.*.title.*' => 'Admite hasta 60 letras.',
            'features.*.text.*' => 'Admite hasta 240 letras.',
            'features.*' => 'Admite hasta '.Landing::MAX_FEATURES.' bloques.',
            'plans.*.title.*' => 'Escribe el nombre del plan, en hasta 60 letras.',
            'plans.*.price.*' => 'Escribe el precio, en hasta 60 letras.',
            'plans.*.text.*' => 'Admite hasta 400 letras.',
            'questions.*.title.*' => 'Escribe la pregunta, en hasta 160 letras.',
            'questions.*.text.*' => 'Escribe la respuesta, en hasta 800 letras.',
            'quotes.*.title.*' => 'Escribe quién lo dice, en hasta 120 letras.',
            'quotes.*.text.*' => 'Escribe la opinión, en hasta 400 letras.',
            'contact_email.*' => 'Escribe un correo válido.',
            'contact_phone.*' => 'Escribe un teléfono válido, de hasta 20 números.',
        ]);

        /** @var list<array{title: string, text?: string|null}> $features */
        $features = $clean['features'];
        $content = ['features' => array_map(fn (array $f): array => ['title' => $f['title'], 'text' => $f['text'] ?? null], $features)];
        foreach (['plans' => ['title', 'price', 'text'], 'questions' => ['title', 'text'], 'quotes' => ['title', 'text']] as $list => $fields) {
            /** @var list<array<string, string|null>> $rows */
            $rows = $clean[$list] ?? [];
            $content[$list] = array_map(fn (array $row): array => array_combine($fields, array_map(fn (string $f): ?string => $row[$f] ?? null, $fields)), $rows);
        }
        $content['form'] = $request->boolean('form');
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
