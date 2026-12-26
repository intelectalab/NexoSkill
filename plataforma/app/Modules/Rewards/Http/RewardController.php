<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Rewards\Application\MyRewards;
use App\Modules\Rewards\Application\Ranking;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Los retos y las insignias de quien hace la petición. */
final readonly class RewardController
{
    public function __construct(private MyRewards $rewards, private CurrentPerson $person) {}

    public function show(Request $request): JsonResponse
    {
        $request->validate(['course' => ['nullable', 'uuid']]);

        return new JsonResponse(['data' => $this->rewards->show($this->person->id(), $request->string('course')->value() ?: null)]);
    }

    public function ranking(Request $request, Ranking $ranking): JsonResponse
    {
        $request->validate(['course' => ['required', 'uuid']]);

        return new JsonResponse(['data' => $ranking->around($this->person->id(), $request->string('course')->value())]);
    }

    public function start(string $challenge): JsonResponse
    {
        return new JsonResponse(['data' => $this->rewards->start($this->person->id(), $challenge)]);
    }

    public function attempt(string $attempt): JsonResponse
    {
        return new JsonResponse(['data' => $this->rewards->open($this->person->id(), $attempt)]);
    }

    public function answer(Request $request, string $attempt, string $question): JsonResponse
    {
        $request->validate(['key' => ['required', 'uuid'], 'response' => ['present', 'array']]);
        /** @var array<array-key, mixed> $response */
        $response = $request->input('response');

        return new JsonResponse(['data' => $this->rewards->answer($this->person->id(), $attempt, $question, $request->string('key')->value(), $response)]);
    }

    public function finish(string $attempt): JsonResponse
    {
        return new JsonResponse(['data' => $this->rewards->finish($this->person->id(), $attempt)]);
    }
}
