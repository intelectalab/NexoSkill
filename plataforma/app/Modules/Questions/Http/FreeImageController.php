<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Questions\Application\FreeImages;
use App\Modules\Questions\Application\QuestionImages;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** El banco libre. Solo lo busca el personal. */
final readonly class FreeImageController
{
    public function open(FreeImages $free): JsonResponse
    {
        return new JsonResponse(['data' => ['open' => $free->isOpen()]]);
    }

    public function index(Request $request, FreeImages $free): JsonResponse
    {
        $request->validate(['q' => ['required', 'string', 'min:2', 'max:100'], 'page' => ['nullable', 'integer', 'between:1,20']], ['q.*' => 'Escribe qué buscas, en dos letras o más.']);

        return new JsonResponse($free->search($request->string('q')->value(), max(1, $request->integer('page', 1))));
    }

    public function show(string $key, FreeImages $free, QuestionImages $images): Response
    {
        return new Response($images->small($free->preview($key)), 200, ['Content-Type' => 'image/webp', 'Cache-Control' => 'private, max-age=86400', 'X-Content-Type-Options' => 'nosniff', 'Content-Security-Policy' => "default-src 'none'; sandbox"]);
    }

    public function store(Request $request, string $key, FreeImages $free): JsonResponse
    {
        $request->validate(['alt' => ['required', 'string', 'max:300']], ['alt.*' => 'Di qué se ve, en hasta 300 letras. Lo oye quien no puede ver la imagen.']);

        return new JsonResponse(['data' => $free->take($key, $request->string('alt')->squish()->value())], 201);
    }
}
