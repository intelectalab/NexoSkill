<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Questions\Application\Banks;
use App\Modules\Questions\Application\QuestionList;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Bancos y temas. Cada cambio de un tema devuelve el banco entero, para pintarlo de nuevo. */
final readonly class BankController
{
    public function __construct(private Banks $banks) {}

    public function general(): JsonResponse
    {
        return $this->respond($this->banks->idFor(null));
    }

    public function course(string $course): JsonResponse
    {
        return $this->respond($this->banks->idFor($course));
    }

    public function addTopic(Request $request, string $bank): JsonResponse
    {
        $this->banks->authorize($bank);
        $id = $this->banks->saveTopic($bank, null, $request->all());

        return new JsonResponse(['data' => $this->banks->show($bank), 'topic_id' => $id], 201);
    }

    public function updateTopic(Request $request, string $topic): JsonResponse
    {
        $bank = $this->banks->authorizeTopic($topic);
        $this->banks->saveTopic($bank, $topic, $request->all());

        return $this->respond($bank);
    }

    /** Abre o cierra la categoría para practicar sin estar en un curso. */
    public function openTopic(Request $request, string $topic): JsonResponse
    {
        $request->validate(['open' => ['required', 'boolean']]);
        $bank = $this->banks->authorizeTopic($topic);
        $this->banks->openForPractice($topic, $request->boolean('open'));

        return $this->respond($bank);
    }

    /** Con «to» se dice a dónde pasa lo que tiene. */
    public function deleteTopic(Request $request, string $topic): JsonResponse
    {
        $request->validate(['to' => ['nullable', 'uuid']]);
        $bank = $this->banks->authorizeTopic($topic);
        $this->banks->deleteTopic($topic, $request->input('to'));

        return $this->respond($bank);
    }

    /** Trae preguntas del banco general al de un curso. */
    public function bring(Request $request, string $course, QuestionList $list): JsonResponse
    {
        $request->validate(['question_ids' => ['required', 'array', 'max:50'], 'question_ids.*' => ['uuid']]);
        /** @var list<string> $ids */
        $ids = array_values($request->input('question_ids'));
        $list->bring($course, $ids);

        return new JsonResponse(null, 204);
    }

    /** Deja de usarla en el curso. En el banco general sigue. */
    public function takeOut(string $course, string $question, CourseDirectory $courses): JsonResponse
    {
        $courses->authorize($course);
        DB::table('course_bank_questions')->where('course_id', $course)->where('question_id', $question)->delete();

        return new JsonResponse(null, 204);
    }

    private function respond(string $bank): JsonResponse
    {
        return new JsonResponse(['data' => $this->banks->show($bank)]);
    }
}
