<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Kinder\Application\RoomGames;
use App\Modules\Kinder\Domain\Game;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Quien enseña en el jardín deja juegos a sus aulas. */
final readonly class RoomGamesController
{
    public function __construct(private RoomGames $games, private CurrentPerson $person) {}

    public function index(string $classroom): JsonResponse
    {
        return new JsonResponse(['data' => $this->games->of($classroom)]);
    }

    public function store(Request $request, string $classroom): JsonResponse
    {
        $request->validate(['world' => ['required', Rule::in(Game::WORLDS)], 'stop' => ['required', 'integer', 'between:1,'.Game::STOPS], 'due_on' => ['required', 'date_format:Y-m-d']],
            ['world.*' => 'Elige un mundo.', 'stop.*' => 'Elige un juego.', 'due_on.*' => 'Elige hasta qué día.']);
        $this->games->assign($classroom, $request->string('world')->value(), $request->integer('stop'), $request->string('due_on')->value(), $this->person->id());

        return $this->index($classroom);
    }

    public function destroy(string $classroom, string $task): JsonResponse
    {
        $this->games->remove($classroom, $task);

        return $this->index($classroom);
    }
}
