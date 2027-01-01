<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Questions\Application\LinkedMedia;
use Illuminate\Http\JsonResponse;

/** Cuántos audios y videos de las preguntas de un curso están en otro sitio: se dice antes de duplicarlo. */
final readonly class LinkedMediaController
{
    public function __invoke(string $course, LinkedMedia $links): JsonResponse
    {
        return new JsonResponse(['data' => ['links' => $links->inCourse($course)]]);
    }
}
