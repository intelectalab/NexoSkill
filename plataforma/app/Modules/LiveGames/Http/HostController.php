<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Http;

use App\Modules\LiveGames\Application\Games;
use App\Modules\LiveGames\Application\GameView;
use App\Modules\Questions\Application\Contracts\LiveWriting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** El docente: la abre desde su curso, la lleva y la proyecta. */
final readonly class HostController
{
    public function __construct(private Games $games, private GameView $view) {}

    public function index(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->games->start($course)]);
    }

    public function store(Request $request, string $course): JsonResponse
    {
        return $this->open($request, $course, null);
    }

    /** Con las que se escribieron en el momento, solas o junto a otras. */
    public function storeWritten(Request $request, string $course): JsonResponse
    {
        return $this->open($request, $course, $this->written($request));
    }

    /** Mientras se escriben o al pegarlas: cuántas entran y qué les falta a las demás. */
    public function check(Request $request, string $course, LiveWriting $writing): JsonResponse
    {
        return new JsonResponse(['data' => $writing->look($course, ...$this->written($request))]);
    }

    /** @return array{string, array<array-key, mixed>} lo pegado y las del formulario */
    private function written(Request $request): array
    {
        $request->validate(['written' => ['nullable', 'required_without:cards', 'string', 'max:60000'], 'cards' => ['nullable', 'array', 'list', 'max:'.Games::QUESTIONS_MAX]],
            ['written.max' => 'Es demasiado texto junto. Deja hasta '.Games::QUESTIONS_MAX.' preguntas.', 'written.*' => 'Escribe al menos una pregunta.', 'cards.*' => 'Van de 1 a '.Games::QUESTIONS_MAX.' preguntas.']);

        return [$request->string('written')->value(), (array) $request->input('cards', [])];
    }

    /** @param array{string, array<array-key, mixed>}|null $written null: no escribió ninguna */
    private function open(Request $request, string $course, ?array $written): JsonResponse
    {
        // Una sola también se puede decir con «quiz» o «topic»
        $request->mergeIfMissing(['quizzes' => array_filter([$request->input('quiz')]), 'topics' => array_filter([$request->input('topic')])]);
        $data = $request->validate([
            'quizzes' => ['array', 'list', 'max:20'], 'quizzes.*' => ['uuid', 'distinct'],
            'topics' => ['array', 'list', 'max:20'], 'topics.*' => ['uuid', 'distinct'],
            'item' => ['nullable', 'uuid'],
            'count' => ['nullable', 'integer', 'between:1,'.Games::QUESTIONS_MAX],
            'seconds' => ['required', 'integer', Rule::in(Games::SECONDS)],
            'style' => ['nullable', 'string'],
        ], [
            'quizzes.max' => 'Elige hasta 20 cuestionarios.',
            'topics.max' => 'Elige hasta 20 categorías.',
            'quizzes.*' => 'Elige un cuestionario o una categoría.',
            'topics.*' => 'Elige un cuestionario o una categoría.',
            'count.*' => 'Van de 1 a '.Games::QUESTIONS_MAX.' preguntas.',
            'seconds.*' => 'Elige cuánto dura cada pregunta.',
        ]);
        if ($written === null && $data['quizzes'] === [] && $data['topics'] === []) {
            throw ValidationException::withMessages(['quizzes' => 'Elige un cuestionario o una categoría.']);
        }
        $id = $this->games->open($course, $data['quizzes'], $data['topics'], $request->integer('count', 10), $request->integer('seconds'), $written, $data['item'] ?? null, $data['style'] ?? 'INTENSE');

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
