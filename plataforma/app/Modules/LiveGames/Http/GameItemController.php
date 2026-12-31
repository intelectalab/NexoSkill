<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Http;

use App\Modules\LiveGames\Application\GameItem;
use App\Modules\LiveGames\Application\Games;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** La partida que es una actividad del curso: la misma pantalla para el alumno y su docente. */
final readonly class GameItemController
{
    public function __construct(private GameItem $items, private Games $games) {}

    public function show(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->items->show($course, $item, $this->games->ofItem($course, $item))]);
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
