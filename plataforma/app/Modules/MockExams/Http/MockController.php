<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Http;

use App\Modules\MockExams\Application\TakeMocks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Los simulacros, para el alumno. Guardar y entregar usan las rutas de un cuestionario: el motor es el mismo. */
final readonly class MockController
{
    public function __construct(private TakeMocks $mocks) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['course' => ['nullable', 'uuid']]);

        return new JsonResponse(['data' => $this->mocks->show($request->string('course')->value() ?: null)]);
    }

    public function start(string $mock): JsonResponse
    {
        return new JsonResponse(['data' => ['id' => $this->mocks->start($mock)]]);
    }

    public function attempt(string $attempt): JsonResponse
    {
        return new JsonResponse(['data' => $this->mocks->attempt($attempt)]);
    }
}
