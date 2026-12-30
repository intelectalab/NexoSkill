<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Http;

use App\Modules\LiveGames\Application\Games;
use App\Modules\LiveGames\Application\GameView;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** El docente: la abre desde su curso, la lleva y la proyecta. */
final readonly class HostController
{
    /** Cuánto puede durar cada pregunta. */
    private const array SECONDS = [10, 20, 30, 60, 90, 120];

    public function __construct(private Games $games, private GameView $view) {}

    public function index(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->games->start($course)]);
    }

    public function store(Request $request, string $course): JsonResponse
    {
        $request->validate([
            'quiz' => ['nullable', 'uuid', 'required_without:topic'],
            'topic' => ['nullable', 'uuid', 'prohibits:quiz'],
            'count' => ['nullable', 'integer', 'between:1,30'],
            'seconds' => ['required', 'integer', Rule::in(self::SECONDS)],
        ], [
            'quiz.*' => 'Elige un cuestionario o una categoría.',
            'topic.*' => 'Elige un cuestionario o una categoría.',
            'count.*' => 'Van de 1 a 30 preguntas.',
            'seconds.*' => 'Elige cuánto dura cada pregunta.',
        ]);
        $id = $this->games->open($course, $request->string('quiz')->value() ?: null, $request->string('topic')->value() ?: null, $request->integer('count', 10), $request->integer('seconds'));

        return new JsonResponse(['data' => ['id' => $id]], 201);
    }

    public function show(string $game): JsonResponse
    {
        $found = $this->games->forHost($game);
        $this->games->seen($found);

        return new JsonResponse(['data' => $this->view->host($found)]);
    }

    public function next(Request $request, string $game): JsonResponse
    {
        $request->validate(['from' => ['required', 'integer', 'min:0']]);
        $this->games->next($game, $request->integer('from'));

        return $this->show($game);
    }

    public function close(Request $request, string $game): JsonResponse
    {
        $request->validate(['from' => ['required', 'integer', 'min:1']]);
        $this->games->close($game, $request->integer('from'));

        return $this->show($game);
    }

    public function finish(string $game): JsonResponse
    {
        $this->games->finish($game);

        return $this->show($game);
    }
}
