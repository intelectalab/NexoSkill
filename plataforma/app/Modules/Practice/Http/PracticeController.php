<?php

declare(strict_types=1);

namespace App\Modules\Practice\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Practice\Application\ErrorNotebook;
use App\Modules\Practice\Application\LearningMap;
use App\Modules\Practice\Application\Practice;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** La práctica y la ruta de quien hace la petición. */
final readonly class PracticeController
{
    public function __construct(private LearningMap $map, private Practice $practice, private ErrorNotebook $errors, private CurrentPerson $person) {}

    public function map(): JsonResponse
    {
        return new JsonResponse(['data' => $this->map->show($this->person->id())]);
    }

    public function add(string $topic): JsonResponse
    {
        $this->map->add($this->person->id(), $topic);

        return $this->map();
    }

    public function remove(string $topic): JsonResponse
    {
        $this->map->remove($this->person->id(), $topic);

        return $this->map();
    }

    public function start(Request $request): JsonResponse
    {
        $request->validate(['topic_id' => ['required', 'uuid'], 'level' => ['required', 'integer', 'between:1,5']]);

        return new JsonResponse(['data' => $this->practice->start($this->person->id(), $request->string('topic_id')->value(), $request->integer('level'))]);
    }

    public function drill(): JsonResponse
    {
        return new JsonResponse(['data' => $this->practice->drill($this->person->id())]);
    }

    public function show(string $practice): JsonResponse
    {
        return new JsonResponse(['data' => $this->practice->open($this->person->id(), $practice)]);
    }

    public function answer(Request $request, string $practice, string $question): JsonResponse
    {
        $request->validate(['key' => ['required', 'uuid'], 'response' => ['present', 'array']]);
        /** @var array<array-key, mixed> $response */
        $response = $request->input('response');

        return new JsonResponse(['data' => $this->practice->answer($this->person->id(), $practice, $question, $request->string('key')->value(), $response)]);
    }

    public function history(PracticeBank $bank): JsonResponse
    {
        return new JsonResponse(['data' => $bank->history($this->person->id())]);
    }

    public function errors(CourseDirectory $courses): JsonResponse
    {
        return new JsonResponse(['data' => $this->errors->list($this->person->id(), array_keys($courses->attended($this->person->id())))]);
    }

    public function error(string $question): JsonResponse
    {
        return new JsonResponse(['data' => $this->errors->show($this->person->id(), $question)]);
    }
}
