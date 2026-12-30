<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Files\Application\Contracts\UploadLimits;
use App\Modules\Questions\Application\QuestionImages;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;

/** La biblioteca de imágenes. Solo para el personal. */
final readonly class ImageController
{
    public function __construct(private QuestionImages $images) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['q' => ['nullable', 'string', 'max:100'], 'page' => ['nullable', 'integer', 'min:1']]);

        return new JsonResponse($this->images->page($request->string('q')->squish()->value(), max(1, $request->integer('page', 1))));
    }

    public function store(Request $request, UploadLimits $limits): JsonResponse
    {
        $most = $limits->now()['image'];
        $request->validate(['file' => ['required', 'file', 'max:'.($most * 1024)]], ['file.*' => "Sube una imagen de hasta $most MB."]);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);

        return new JsonResponse(['data' => $this->images->add($file, $request->except('file'))], 201);
    }

    public function update(Request $request, string $image): JsonResponse
    {
        return new JsonResponse(['data' => $this->images->change($image, $request->all())]);
    }

    /** Por un reclamo: deja de verse en todos los cursos de la institución. */
    public function withdraw(string $image): JsonResponse
    {
        $this->images->withdraw($image);

        return new JsonResponse(null, 204);
    }

    public function destroy(string $image): JsonResponse
    {
        $this->images->remove($image);

        return new JsonResponse(null, 204);
    }
}
