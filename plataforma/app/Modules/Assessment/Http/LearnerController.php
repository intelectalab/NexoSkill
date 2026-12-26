<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Http;

use App\Modules\Assessment\Application\LearnerGrades;
use App\Modules\Assessment\Application\LearnerTasks;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;

/** Las tareas y las notas de quien hace la petición. */
final readonly class LearnerController
{
    public function __construct(private LearnerTasks $tasks, private LearnerGrades $grades, private CurrentPerson $person) {}

    public function grades(): JsonResponse
    {
        return new JsonResponse(['data' => $this->grades->list($this->person->id())]);
    }

    public function courseGrades(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->grades->course($this->person->id(), $course)]);
    }

    public function task(string $course, string $item): JsonResponse
    {
        return new JsonResponse(['data' => $this->tasks->show($this->person->id(), $course, $item)]);
    }

    public function upload(Request $request, string $course, string $item): JsonResponse
    {
        $request->validate(['file' => ['required', 'file']], ['file.*' => 'No se pudo subir el archivo. Revisa que no pese demasiado y prueba otra vez.']);
        $file = $request->file('file');
        assert($file instanceof UploadedFile);

        return new JsonResponse(['data' => $this->tasks->upload($this->person->id(), $course, $item, $file)], 201);
    }

    public function doneAtHome(string $course, string $item): Response
    {
        $this->tasks->doneAtHome($this->person->id(), $course, $item);

        return response()->noContent();
    }

    public function save(Request $request, string $course, string $item): JsonResponse
    {
        $request->validate(['text' => ['present', 'nullable', 'string', 'max:20000'], 'file_ids' => ['present', 'array', 'max:20'], 'file_ids.*' => ['uuid'], 'submit' => ['required', 'boolean']],
            ['text.*' => 'Tu texto admite hasta 20 000 letras.']);
        /** @var list<string> $files */
        $files = array_values((array) $request->input('file_ids'));
        $this->tasks->save($this->person->id(), $course, $item, $request->string('text')->value(), $files, $request->boolean('submit'));

        return new JsonResponse(['data' => $this->tasks->show($this->person->id(), $course, $item)]);
    }
}
