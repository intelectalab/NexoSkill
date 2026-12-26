<?php

declare(strict_types=1);

namespace App\Modules\Participation\Http;

use App\Modules\Participation\Application\PostFiles;
use App\Modules\Participation\Application\Room;
use App\Modules\Participation\Application\Rooms;
use App\Modules\Participation\Application\Survey;
use App\Modules\Participation\Application\SurveyResults;
use App\Modules\Participation\Application\SurveySheet;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

final readonly class SurveyController
{
    public function __construct(private Rooms $rooms, private Survey $survey, private SurveyResults $results) {}

    public function show(string $course, string $item): JsonResponse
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

    public function upload(Request $request, string $course, string $item, PostFiles $files): JsonResponse
    {
        $room = $this->rooms->enter($course, $item, 'SURVEY');
        abort_unless(in_array('FILE', array_column($room->content['questions'], 'kind'), true), 404);

        return new JsonResponse(['data' => $files->receive($room, $request)], 201);
    }

    public function export(string $course, string $item): BinaryFileResponse
    {
        $room = $this->staff($course, $item);
        $rows = $this->survey->visible($room)['rows'];
        $path = (string) tempnam(sys_get_temp_dir(), 'encuesta');
        SurveySheet::results($path, $room->content['questions'], $this->results->of($room, $rows), $rows, $this->rooms->authors($rows->pluck('user')->all()), $room->content['anonymous']);

        return response()->download($path, 'resultados-encuesta.xlsx')->deleteFileAfterSend();
    }

    /** Las que hacen alguna de las mismas preguntas en otro curso que dicta. */
    public function comparable(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->results->comparable($this->staff($course, $item))]);
    }

    public function compare(string $course, string $item, string $other, string $otherItem): JsonResponse
    {
        $mine = $this->staff($course, $item);
        $theirs = $this->staff($other, $otherItem);
        ['answered' => $answered, 'rows' => $rows] = $this->survey->visible($theirs);

        return new JsonResponse(['data' => ['answered' => $answered, 'shown' => $rows->count(), 'results' => (object) $this->results->against($mine, $theirs, $rows)]]);
    }

    private function staff(string $course, string $item): Room
    {
        $room = $this->rooms->enter($course, $item, 'SURVEY');
        $room->requireStaff();

        return $room;
    }
}
