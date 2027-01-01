<?php

declare(strict_types=1);

namespace App\Modules\Practice\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Practice\Application\Contracts\LevelTests;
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

    public function map(Request $request): JsonResponse
    {
        return new JsonResponse(['data' => $this->map->show($this->person->id(), self::course($request))]);
    }

    public function add(Request $request, string $topic): JsonResponse
    {
        $this->map->add($this->person->id(), $topic);

        return $this->map($request);
    }

    public function remove(Request $request, string $topic): JsonResponse
    {
        $this->map->remove($this->person->id(), $topic);

        return $this->map($request);
    }

    public function start(Request $request): JsonResponse
    {
        $request->validate(['topic_id' => ['required', 'uuid'], 'level' => ['required', 'integer', 'between:1,5']]);

        return new JsonResponse(['data' => $this->practice->start($this->person->id(), $request->string('topic_id')->value(), $request->integer('level'))]);
    }

    public function drill(Request $request): JsonResponse
    {
        return new JsonResponse(['data' => $this->practice->drill($this->person->id(), self::course($request))]);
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

    /** Una pieza colocada o tocada en una lámina: cómo quedó. */
    public function piece(Request $request, PracticeBank $bank, string $practice, string $question): JsonResponse
    {
        $request->validate(['piece' => ['required', 'string', 'max:40'], 'to' => ['nullable', 'string', 'max:40']]);

        return new JsonResponse(['data' => $bank->piece($this->person->id(), $practice, $question, $request->string('piece')->value(), $request->string('to')->value())]);
    }

    /** La prueba de nivel de un tema: por dónde empezar. */
    public function level(string $topic, LevelTests $tests): JsonResponse
    {
        return new JsonResponse(['data' => $tests->startTopic($this->person->id(), $topic)]);
    }

    public function answerLevel(Request $request, string $test, string $question, LevelTests $tests): JsonResponse
    {
        $request->validate(['key' => ['required', 'uuid'], 'response' => ['present', 'array']]);
        /** @var array<array-key, mixed> $response */
        $response = $request->input('response');

        return new JsonResponse(['data' => $tests->answer($this->person->id(), $test, $question, $request->string('key')->value(), $response)]);
    }

    public function history(PracticeBank $bank): JsonResponse
    {
        return new JsonResponse(['data' => $bank->history($this->person->id())]);
    }

    public function errors(Request $request, CourseDirectory $courses): JsonResponse
    {
        $mine = array_keys($courses->attended($this->person->id()));
        $course = self::course($request);
        abort_if($course !== null && ! in_array($course, $mine, true), 404);

        return new JsonResponse(['data' => $this->errors->list($this->person->id(), $course === null ? $mine : [$course], $course !== null)]);
    }

    public function error(string $question): JsonResponse
    {
        return new JsonResponse(['data' => $this->errors->show($this->person->id(), $question)]);
    }

    /** Desde la pestaña de un curso llega cuál es; desde Mi ruta, ninguno. */
    private static function course(Request $request): ?string
    {
        $request->validate(['course' => ['nullable', 'uuid']]);

        return $request->string('course')->value() ?: null;
    }
}
