<?php

declare(strict_types=1);

namespace App\Modules\Family\Http;

use App\Modules\Family\Application\ChildOverview;
use App\Modules\Identity\Application\Contracts\Guardianship;
use Illuminate\Http\JsonResponse;

/** Cada petición comprueba el vínculo: si la institución lo retira, deja de responder en ese momento. */
final readonly class FamilyController
{
    public function __construct(private Guardianship $family, private ChildOverview $overview) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => ['children' => $this->family->children(), 'waiting' => $this->family->waiting()]]);
    }

    public function show(string $student): JsonResponse
    {
        return new JsonResponse(['data' => $this->overview->of($this->family->child($student))]);
    }

    public function attendance(string $student): JsonResponse
    {
        return new JsonResponse(['data' => $this->overview->attendance($this->family->child($student)['id'])]);
    }

    public function course(string $student, string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->overview->course($this->family->child($student)['id'], $course)]);
    }
}
