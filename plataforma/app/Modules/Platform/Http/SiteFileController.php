<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Files\Application\Contracts\TextFiles;
use App\Modules\Files\Application\Contracts\TextUpload;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Lo que el equipo de NexoSkill pone dentro de un artículo o de una respuesta. */
final readonly class SiteFileController
{
    public function __construct(private TextFiles $files) {}

    public function store(Request $request): JsonResponse
    {
        [$file, $kind] = TextUpload::read($request);

        return new JsonResponse(['data' => $this->files->storeForSite($file, $kind)], 201);
    }

    public function show(string $file): Response
    {
        return $this->files->openFromSite($file) ?? abort(404);
    }
}
