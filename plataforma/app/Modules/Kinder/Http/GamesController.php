<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Kinder\Application\Games;
use App\Modules\Kinder\Application\PlayTime;
use App\Modules\Kinder\Domain\Game;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Los juegos listos, para el niño que entró. */
final readonly class GamesController
{
    public function __construct(private Games $games, private PlayTime $time, private CurrentPerson $person) {}

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->games->of($this->person->id())]);
    }

    /** La pantalla sigue abierta. */
    public function beat(): JsonResponse
    {
        $this->time->beat($this->person->id());

        return new JsonResponse(['data' => $this->time->of($this->person->id())]);
    }

    public function finish(Request $request): JsonResponse
    {
        $request->validate(['world' => ['required', Rule::in(Game::WORLDS)], 'stop' => ['required', 'integer', 'between:1,'.Game::STOPS], 'slips' => ['required', 'integer', 'between:0,999']]);
        $won = $this->games->finish($this->person->id(), $request->string('world')->value(), $request->integer('stop'), $request->integer('slips'));

        return new JsonResponse(['data' => [...$won, 'progress' => $this->games->of($this->person->id())]]);
    }
}
