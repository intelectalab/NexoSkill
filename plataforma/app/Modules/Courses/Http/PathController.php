<?php

declare(strict_types=1);

namespace App\Modules\Courses\Http;

use App\Modules\Courses\Application\Paths;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Las rutas que propone la institución, y la que sigue cada alumno. */
final readonly class PathController
{
    public function __construct(private Paths $paths, private CurrentPerson $person) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->paths->all()]);
    }

    public function save(Request $request, ?string $path = null): JsonResponse
    {
        $request->validate(['name' => ['required', 'string', 'max:60'], 'audience' => ['nullable', 'string', 'max:160'], 'visible' => ['required', 'boolean'],
            'courses' => ['required', 'array', 'list', 'between:1,30'], 'courses.*' => ['uuid', 'distinct']],
            ['name.*' => 'Escribe un nombre, en hasta 60 letras.', 'audience.*' => 'Admite hasta 160 letras.', 'courses.*' => 'Elige de 1 a 30 cursos.']);
        /** @var list<string> $courses */
        $courses = $request->input('courses');
        $this->paths->save($path, $request->string('name')->squish()->value(), $request->string('audience')->squish()->value() ?: null, $request->boolean('visible'), $courses);

        return $this->index();
    }

    public function destroy(string $path): JsonResponse
    {
        $this->paths->delete($path);

        return $this->index();
    }

    public function mine(): JsonResponse
    {
        return new JsonResponse(['data' => $this->paths->of($this->person->id())]);
    }

    public function follow(string $path): JsonResponse
    {
        $this->paths->follow($this->person->id(), $path);

        return $this->mine();
    }

    public function unfollow(): JsonResponse
    {
        $this->paths->unfollow($this->person->id());

        return $this->mine();
    }
}
