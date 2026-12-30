<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Platform\Infrastructure\PostStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

/** El blog: lo lee cualquiera y lo escribe solo el equipo de NexoSkill. */
final readonly class PostController
{
    public function __construct(private PostStore $posts) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->posts->published(100)]);
    }

    public function show(string $slug): JsonResponse
    {
        return new JsonResponse(['data' => $this->posts->read($slug)]);
    }

    public function image(string $name): Response
    {
        $path = $this->posts->imagePath($name) ?? abort(404);

        return Storage::disk(config()->string('filesystems.files_disk'))->response($path, 'articulo.webp', [
            'Content-Type' => 'image/webp', 'Cache-Control' => 'public, max-age=86400', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function all(): JsonResponse
    {
        return new JsonResponse(['data' => $this->posts->all()]);
    }

    public function save(Request $request, ?string $post = null): JsonResponse
    {
        $request->validate([
            'title' => ['required', 'string', 'max:90'],
            'slug' => ['required', 'string', 'max:80', 'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/D', Rule::unique('pgsql_platform.platform_posts', 'slug')->ignore($post)],
            'summary' => ['required', 'string', 'max:200'],
            'category' => ['required', 'string', 'max:40'],
            'body' => ['required', 'string', 'max:20000'],
            'published_at' => ['nullable', 'date'],
        ], [
            'title.*' => 'Escribe el título, en hasta 90 letras.', 'slug.unique' => 'Otro artículo ya usa esta dirección.', 'slug.*' => 'Usa minúsculas sin tildes, números y guiones.',
            'summary.*' => 'Escribe el resumen, en hasta 200 letras.', 'category.*' => 'Elige una categoría, o escribe una nueva en hasta 40 letras.', 'body.*' => 'Escribe el artículo, en hasta 20 000 letras.', 'published_at.*' => 'Elige una fecha.',
        ]);
        $values = ['published_at' => $request->filled('published_at') ? Carbon::parse($request->string('published_at')->value())->toIso8601String() : null];
        foreach (['title', 'slug', 'summary', 'category', 'body'] as $field) {
            $values[$field] = $request->string($field)->trim()->value();
        }
        $id = $this->posts->save($post, $values, PlatformAdminId::of($request));

        return new JsonResponse(['data' => $this->posts->all(), 'id' => $id], $post === null ? 201 : 200);
    }

    public function storeImage(Request $request, ImageStore $images, string $post): JsonResponse
    {
        $request->validate(['image' => ['required', 'file', 'max:10240']], ['image.*' => 'Sube una imagen de hasta 10 MB.']);
        $upload = $request->file('image');
        assert($upload instanceof UploadedFile);
        $this->posts->saveImage($post, $images->toWebp($upload, 1600, 'image'));

        return $this->all();
    }

    public function removeImage(string $post): JsonResponse
    {
        $this->posts->saveImage($post, null);

        return $this->all();
    }

    public function destroy(string $post): JsonResponse
    {
        $this->posts->delete($post);

        return $this->all();
    }
}
