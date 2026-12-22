<?php

declare(strict_types=1);

namespace App\Modules\Participation\Http;

use App\Modules\Participation\Application\Choice;
use App\Modules\Participation\Application\Rooms;
use App\Modules\Participation\Application\Survey;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Elección y encuesta. */
final readonly class VoteController
{
    public function __construct(private Rooms $rooms, private Choice $choice, private Survey $survey) {}

    public function choice(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->choice->show($this->rooms->enter($course, $item, 'CHOICE'))]);
    }

    public function vote(Request $request, string $course, string $item): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'CHOICE');
        $this->choice->vote($room, $request->validate(['option_id' => ['required', 'uuid']])['option_id']);

        return new JsonResponse(['data' => $this->choice->show($room)]);
    }

    public function survey(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->survey->show($this->rooms->enter($course, $item, 'SURVEY'))]);
    }

    public function answer(Request $request, string $course, string $item): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'SURVEY');
        $request->validate(['answers' => ['present', 'array']]);
        $this->survey->answer($room, (array) $request->input('answers'));

        return new JsonResponse(['data' => $this->survey->show($room)]);
    }
}
