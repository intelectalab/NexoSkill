<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\LiveGames\Application\Games;
use App\Modules\LiveGames\Application\GameView;
use App\Modules\LiveGames\Application\LiveChannel;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** El alumno matriculado: entra con el código o desde su curso, y responde. */
final readonly class PlayerController
{
    public function __construct(private Games $games, private GameView $view, private LiveChannel $channel, private CurrentPerson $person) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->games->mine()]);
    }

    public function find(Request $request): JsonResponse
    {
        // Proyectado se lee «123 456»: así también vale
        $code = preg_replace('/\s+/', '', $request->string('code')->value());
        validator(['code' => $code], ['code' => ['required', 'regex:/^[0-9]{6}$/D']], ['code.*' => 'El código tiene 6 números.'])->validate();
        $game = $this->games->byCode((string) $code);

        return new JsonResponse(['data' => ['id' => $game->id, 'course_id' => $game->course_id]]);
    }

    public function join(string $game): JsonResponse
    {
        return new JsonResponse(['data' => $this->view->player($this->games->join($game))]);
    }

    public function show(string $game): JsonResponse
    {
        return new JsonResponse(['data' => $this->view->player($this->games->forStudent($game))]);
    }

    public function answer(Request $request, string $game): JsonResponse
    {
        $request->validate(['question' => ['required', 'uuid'], 'response' => ['present', 'array']]);
        /** @var array<array-key, mixed> $response */
        $response = $request->input('response');
        $this->games->answer($game, $request->string('question')->value(), $response);

        return new JsonResponse(null, 204);
    }

    /** El permiso para escuchar el canal de esta partida: el alumno del curso o quien lo edita. */
    public function channel(Request $request, string $game): JsonResponse
    {
        $request->validate(['socket_id' => ['required', 'string', 'regex:/^\d{1,20}\.\d{1,20}$/D']]);
        $found = $this->person->role() === 'STUDENT' ? $this->games->forStudent($game) : $this->games->forHost($game);
        abort_if($this->channel->address($found->id) === null, 404);

        return new JsonResponse(['data' => ['auth' => $this->channel->permit($found->id, $request->string('socket_id')->value())]]);
    }
}
