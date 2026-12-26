<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Http;

use App\Modules\Assessment\Application\GradeTasks;
use App\Modules\Assessment\Application\GradingSettings;
use App\Modules\Assessment\Application\TeacherGrades;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Lo que hace el docente con las notas: calificar entregas, ver el libro del curso y poner los pesos. */
final readonly class GradingController
{
    public function __construct(private GradeTasks $tasks, private TeacherGrades $grades, private GradingSettings $settings, private CourseDirectory $courses) {}

    public function queue(): JsonResponse
    {
        return new JsonResponse(['data' => $this->tasks->queue()]);
    }

    public function work(string $work): JsonResponse
    {
        return new JsonResponse(['data' => $this->tasks->show($work)]);
    }

    public function gradeWork(Request $request, string $work): JsonResponse
    {
        $request->validate(['grade' => ['required', 'string', 'max:10'], 'feedback' => ['nullable', 'string', 'max:4000'], 'met' => ['array'], 'met.*' => ['integer', 'between:0,9'], 'levels' => ['array', 'max:10'], 'levels.*' => ['integer', 'between:0,5']],
            ['grade.*' => 'Pon la nota.', 'feedback.*' => 'El comentario admite hasta 4000 letras.']);
        /** @var list<int> $met */
        $met = array_values((array) $request->input('met'));
        /** @var array<array-key, int> $levels */
        $levels = (array) $request->input('levels');
        $this->tasks->grade($work, $request->string('grade')->value(), trim($request->string('feedback')->value()) ?: null, $met, $levels);

        return new JsonResponse(['data' => $this->tasks->show($work)]);
    }

    public function comments(): JsonResponse
    {
        return new JsonResponse(['data' => $this->tasks->comments()]);
    }

    public function returnWork(Request $request, string $work): JsonResponse
    {
        $request->validate(['feedback' => ['required', 'string', 'max:4000']], ['feedback.*' => 'Escribe qué tiene que corregir.']);
        $this->tasks->giveBack($work, trim($request->string('feedback')->value()));

        return new JsonResponse(['data' => $this->tasks->show($work)]);
    }

    public function book(string $course): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => $this->grades->sheet($course)]);
    }

    public function change(Request $request, string $course, string $student, string $item): JsonResponse
    {
        $this->courses->authorize($course);
        $request->validate(['grade' => ['present', 'nullable', 'string', 'max:10'], 'reason' => ['required', 'string', 'max:300']], ['reason.*' => 'Escribe por qué cambias la nota, en hasta 300 letras.', 'grade.*' => 'Escribe la nota.']);
        $grade = trim($request->string('grade')->value());
        $this->grades->change($course, $student, $item, $grade === '' ? null : $grade, trim($request->string('reason')->value()));

        return new JsonResponse(['data' => $this->grades->sheet($course)]);
    }

    public function history(string $course, string $student, string $item): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => $this->grades->history($course, $student, $item)]);
    }

    public function weights(string $course): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => $this->settings->show($course)]);
    }

    public function saveWeights(Request $request, string $course): JsonResponse
    {
        $this->courses->authorize($course);
        $this->settings->save($course, $request->all());

        return new JsonResponse(['data' => $this->settings->show($course)]);
    }

    public function previewWeights(Request $request, string $course): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => ['students' => $this->settings->affected($course, $request->all())]]);
    }
}
