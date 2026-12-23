<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Http;

use App\Modules\Agenda\Application\Timetable;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final readonly class TimetableController
{
    private const string CLOCK = 'regex:/^([01]\d|2[0-3]):[0-5]\d$/D';

    public function __construct(private Timetable $timetable, private CurrentPerson $person, private CourseDirectory $courses) {}

    /** El de los cursos del alumno, el del docente, o el del docente que elige el administrador. */
    public function index(Request $request): JsonResponse
    {
        if ($this->person->role() === 'STUDENT') {
            return new JsonResponse(['data' => $this->timetable->ofStudent($this->person->id())]);
        }
        $request->validate(['teacher' => ['nullable', 'uuid']]);

        return $this->of($this->timetable->teacher($request->string('teacher')->value() ?: null));
    }

    public function teachers(): JsonResponse
    {
        return new JsonResponse(['data' => $this->timetable->teachers()]);
    }

    /** Los cursos que puede poner en ese horario. */
    public function courses(Request $request): JsonResponse
    {
        $request->validate(['teacher' => ['nullable', 'uuid']]);
        $list = $this->courses->taught($this->timetable->teacher($request->string('teacher')->value() ?: null));

        return new JsonResponse(['data' => array_map(fn (string $id, string $title): array => ['id' => $id, 'title' => $title], array_keys($list), $list)]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['teacher_id' => ['nullable', 'uuid']]);
        $teacher = $this->timetable->teacher($request->string('teacher_id')->value() ?: null);
        $this->timetable->save(null, $teacher, self::block($request));

        return $this->of($teacher, 201);
    }

    public function update(Request $request, string $block): JsonResponse
    {
        $teacher = $this->timetable->owner($block);
        $this->timetable->save($block, $teacher, self::block($request));

        return $this->of($teacher);
    }

    public function destroy(string $block): JsonResponse
    {
        return $this->of($this->timetable->remove($block));
    }

    private function of(string $teacher, int $status = 200): JsonResponse
    {
        return new JsonResponse(['data' => $this->timetable->ofTeacher($teacher)], $status);
    }

    /** @return array{course_id: string|null, title: string|null, campus_id: string|null, room: string|null, weekday: int, starts: int, ends: int} */
    private static function block(Request $request): array
    {
        $request->validate([
            'course_id' => ['nullable', 'uuid'], 'title' => ['required_without:course_id', 'nullable', 'string', 'max:80'], 'campus_id' => ['nullable', 'uuid'], 'room' => ['nullable', 'string', 'max:40'],
            'weekday' => ['required', 'integer', 'between:1,7'], 'starts' => ['required', 'string', self::CLOCK], 'ends' => ['required', 'string', self::CLOCK, 'after:starts'],
        ], ['course_id.*' => 'Elige un curso.', 'title.*' => 'Escribe qué es, en hasta 80 letras.', 'campus_id.*' => 'Elige una sede.', 'room.*' => 'Hasta 40 letras.', 'weekday.*' => 'Elige el día.', 'starts.*' => 'Elige a qué hora empieza.', 'ends.*' => 'Tiene que terminar después de empezar.']);
        $minutes = fn (string $key): int => (int) substr($request->string($key)->value(), 0, 2) * 60 + (int) substr($request->string($key)->value(), 3);
        $text = fn (string $key): ?string => $request->string($key)->squish()->value() ?: null;

        return ['course_id' => $text('course_id'), 'title' => $text('title'), 'campus_id' => $text('campus_id'), 'room' => $text('room'), 'weekday' => $request->integer('weekday'), 'starts' => $minutes('starts'), 'ends' => $minutes('ends')];
    }
}
