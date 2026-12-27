<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Http;

use App\Modules\Assessment\Application\WriteToMissing;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class MissingController
{
    public function __invoke(Request $request, WriteToMissing $write, string $course, string $item): JsonResponse
    {
        $request->validate(['text' => ['required', 'string', 'max:600']], ['text.*' => 'Escribe el mensaje, de hasta 600 letras.']);

        return new JsonResponse(['data' => ['sent' => $write($course, $item, $request->string('text')->trim()->value())]]);
    }
}
