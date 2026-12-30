<?php

declare(strict_types=1);

namespace App\Modules\Files\Http;

use App\Modules\Files\Application\Contracts\TextUpload;
use App\Modules\Files\Application\Contracts\UploadLimits;
use App\Modules\Files\Application\TextFileStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Lo que se pone dentro de un texto: lo sube quien lo escribe y lo abre quien ingresó a la misma institución. */
final readonly class TextFileController
{
    public function __construct(private TextFileStore $files) {}

    public function store(Request $request, UploadLimits $limits): JsonResponse
    {
        [$file, $kind] = TextUpload::read($request, $limits);

        return new JsonResponse(['data' => $this->files->store($file, $kind)], 201);
    }

    public function copy(string $picture): JsonResponse
    {
        return new JsonResponse(['data' => $this->files->copyPicture($picture)], 201);
    }

    /** Lo que se pega de Google Docs trae sus imágenes como direcciones de Google. De otro sitio no se copia nada. */
    public function bring(Request $request): JsonResponse
    {
        $request->validate(['url' => ['required', 'string', 'max:4000', 'regex:#^https://([a-z0-9-]+\.)+googleusercontent\.com/#Di']], ['url.*' => 'Solo se traen imágenes de Google Docs.']);
        $id = $this->files->bring($request->string('url')->value());

        return $id === null ? new JsonResponse(['code' => 'NO_IMAGE', 'message' => 'Esa imagen no se pudo traer.'], 422) : new JsonResponse(['data' => ['id' => $id, 'name' => 'imagen', 'status' => 'CLEAN']], 201);
    }

    public function show(string $file): Response
    {
        return $this->files->open($file) ?? abort(404);
    }
}
