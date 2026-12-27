<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\NewsStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Novedades de NexoSkill dentro de todos los campus. */
final readonly class NewsController
{
    public function __construct(private NewsStore $news) {}

    /** Lo que lee el personal de una institución. */
    public function visible(): JsonResponse
    {
        return new JsonResponse(['data' => array_map(fn (array $n): array => array_diff_key($n, ['visible' => true]), $this->news->visible())]);
    }

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->news->all()]);
    }

    public function save(Request $request, ?string $news = null): JsonResponse
    {
        $request->validate(['title' => ['required', 'string', 'max:90'], 'body' => ['required', 'string', 'max:600'], 'visible' => ['required', 'boolean']], ['title.*' => 'Escribe el título, en hasta 90 letras.', 'body.*' => 'Escribe el mensaje, en hasta 600 letras.']);
        $this->news->save($news, ['title' => $request->string('title')->squish()->value(), 'body' => $request->string('body')->trim()->value(), 'is_visible' => $request->boolean('visible')]);

        return $this->index()->setStatusCode($news === null ? 201 : 200);
    }

    public function destroy(string $news): JsonResponse
    {
        $this->news->remove($news);

        return $this->index();
    }
}
