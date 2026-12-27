<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Http;

use App\Modules\Assessment\Application\ForumGrades;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class ForumGradeController
{
    public function __construct(private ForumGrades $grades, private CourseDirectory $courses) {}

    public function index(string $course, string $item): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => $this->grades->board($course, $item)]);
    }

    public function show(string $course, string $item, string $student): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => $this->grades->one($course, $item, $student)]);
    }

    public function update(Request $request, string $course, string $item, string $student): JsonResponse
    {
        $this->courses->authorize($course);
        $request->validate(['grade' => ['required', 'string', 'max:10'], 'feedback' => ['nullable', 'string', 'max:4000']], ['grade.*' => 'Pon la nota.', 'feedback.*' => 'El comentario admite hasta 4000 letras.']);
        $this->grades->grade($course, $item, $student, $request->string('grade')->value(), trim($request->string('feedback')->value()) ?: null);

        return new JsonResponse(['data' => $this->grades->board($course, $item)]);
    }

    public function mine(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->grades->mine($course, $item)]);
    }
}
