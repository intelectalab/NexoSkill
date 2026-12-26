<?php

declare(strict_types=1);

namespace App\Modules\Files\Http;

use App\Modules\Files\Application\Contracts\TextUpload;
use App\Modules\Files\Application\TextFileStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Lo que se pone dentro de un texto: lo sube quien lo escribe y lo abre quien ingresó a la misma institución. */
final readonly class TextFileController
{
    public function __construct(private TextFileStore $files) {}

    public function store(Request $request): JsonResponse
    {
        [$file, $kind] = TextUpload::read($request);

        return new JsonResponse(['data' => $this->files->store($file, $kind)], 201);
    }

    public function copy(string $picture): JsonResponse
    {
        return new JsonResponse(['data' => $this->files->copyPicture($picture)], 201);
    }

    public function show(string $file): Response
    {
        return $this->files->open($file) ?? abort(404);
    }
}
