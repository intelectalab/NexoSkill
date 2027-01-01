<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Http;

use App\Modules\LiveGames\Application\GameItem;
use App\Modules\LiveGames\Application\Games;
use App\Modules\LiveGames\Application\GameSettings;
use App\Modules\LiveGames\Application\Runs;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** La partida que es una actividad del curso: la misma pantalla para el alumno y su docente. */
final readonly class GameItemController
{
    public function __construct(private GameItem $items, private Games $games, private Runs $runs) {}

    public function show(string $course, string $item): JsonResponse
    {
        $shown = $this->items->show($course, $item, $this->games->ofItem($course, $item));

        return new JsonResponse(['data' => $shown['mode'] === GameSettings::SCHEDULED ? $this->runs->around($course, $item, $shown) : $shown]);
    }

    /** El alumno empieza la programada, o vuelve a donde iba. */
    public function start(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->runs->start($course, $item)]);
    }

    public function answer(Request $request, string $course, string $item): JsonResponse
    {
        $request->validate(['question' => ['required', 'uuid'], 'response' => ['present', 'array']]);
        /** @var array<array-key, mixed> $response */
        $response = $request->input('response');

        return new JsonResponse(['data' => $this->runs->answer($course, $item, $request->string('question')->value(), $response)]);
    }

    public function next(Request $request, string $course, string $item): JsonResponse
    {
        $request->validate(['from' => ['required', 'integer', 'min:1']]);

        return new JsonResponse(['data' => $this->runs->next($course, $item, $request->integer('from'))]);
    }

    /** A quien faltó a clase. Solo se marca: nadie pierde lo que ya hizo. */
    public function mark(Request $request, string $course, string $item): JsonResponse
    {
        $request->validate(['students' => ['required', 'array', 'list', 'max:500'], 'students.*' => ['uuid', 'distinct']], ['students.*' => 'Elige a quién se la marcas.']);
        /** @var list<string> $students */
        $students = $request->input('students');
        $this->items->mark($course, $item, $students);

        return $this->show($course, $item);
    }
}
