<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\LearnerCourse;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\JsonResponse;

/** Lo que ve el alumno: siempre la versión publicada. */
final readonly class LearnController
{
    public function __construct(private LearnerCourse $courses, private CurrentPerson $person) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->courses->list($this->person->id())]);
    }

    public function show(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->courses->show($this->person->id(), $course)]);
    }

    public function item(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->courses->item($this->person->id(), $course, $item)]);
    }

    public function complete(string $course, string $item): JsonResponse
    {
        $this->courses->markDone($this->person->id(), $course, $item);

        return new JsonResponse(['data' => $this->courses->show($this->person->id(), $course)]);
    }
}
