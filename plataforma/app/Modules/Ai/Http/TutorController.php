<?php

declare(strict_types=1);

namespace App\Modules\Ai\Http;

use App\Modules\Ai\Application\Tutor;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** La ayuda con IA de quien estudia. */
final readonly class TutorController
{
    public function __construct(private Tutor $tutor, private CurrentPerson $me) {}

    public function state(): JsonResponse
    {
        return new JsonResponse(['data' => $this->tutor->state($this->me->id())]);
    }

    public function ask(Request $request): JsonResponse
    {
        $request->validate(['key' => ['required', 'uuid'], 'task' => ['required', Rule::in(['EXPLAIN', 'START', 'WEAK'])], 'question' => ['required_if:task,EXPLAIN', 'uuid'], 'topic' => ['required_if:task,START', 'uuid'], 'course' => ['nullable', 'uuid']]);
        $key = $request->string('key')->value();
        $id = match ($request->string('task')->value()) {
            'EXPLAIN' => $this->tutor->explain($this->me->id(), $key, $request->string('question')->value()),
            'START' => $this->tutor->start($this->me->id(), $key, $request->string('topic')->value()),
            default => $this->tutor->weak($this->me->id(), $key, $request->string('course')->value() ?: null),
        };

        return new JsonResponse(['data' => ['id' => $id]], 201);
    }

    public function show(string $job): JsonResponse
    {
        return new JsonResponse(['data' => $this->tutor->answer($this->me->id(), $job)]);
    }
}
