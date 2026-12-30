<?php

declare(strict_types=1);

namespace App\Modules\Questions\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Questions\Application\ExamBoard;
use App\Modules\Questions\Application\ExamPool;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Un examen publicado, para su docente. */
final readonly class ExamController
{
    public function __construct(private ExamBoard $board, private ExamPool $pool, private CourseDirectory $courses) {}

    public function topics(Request $request, string $course): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => array_map(fn (array $t): array => [...$t, 'counts' => (object) $t['counts']], $this->pool->topics($course, $request->boolean('games')))]);
    }

    public function show(string $course, string $item): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => $this->board->show($course, $item)]);
    }

    public function analysis(string $course, string $item): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => $this->board->analysis($course, $item)]);
    }

    public function except(Request $request, string $course, string $item): JsonResponse
    {
        $this->courses->authorize($course);
        $request->validate([
            'student_ids' => ['required', 'array', 'max:500'], 'student_ids.*' => ['uuid', 'distinct'], 'extra_percent' => ['required', 'integer', 'between:0,300'],
            'extra_attempts' => ['required', 'integer', 'between:0,10'], 'closes_at' => ['present', 'nullable', 'date'], 'reason' => ['nullable', 'string', 'max:300'],
        ], ['student_ids.*' => 'Elige para quién es.', 'extra_percent.*' => 'De 0 a 300 %.', 'extra_attempts.*' => 'De 0 a 10 intentos.', 'closes_at.*' => 'Elige una fecha y hora.', 'reason.*' => 'El motivo admite hasta 300 letras.']);
        /** @var list<string> $students */
        $students = array_values((array) $request->input('student_ids'));
        $this->board->except($course, $item, $students, $request->integer('extra_percent'), $request->integer('extra_attempts'), $request->string('closes_at')->value() ?: null, trim($request->string('reason')->value()) ?: null);

        return $this->show($course, $item);
    }

    public function code(Request $request, string $course, string $item): JsonResponse
    {
        $this->courses->authorize($course);
        $request->validate(['code' => ['present', 'nullable', 'string', 'min:4', 'max:40']], ['code.*' => 'La clave lleva de 4 a 40 letras o números.']);
        $this->board->setCode($course, $item, $request->string('code')->value() ?: null);

        return $this->show($course, $item);
    }

    public function events(string $course, string $item, string $attempt): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => $this->board->events($course, $item, $attempt)]);
    }

    public function close(Request $request, string $course, string $item, string $attempt): JsonResponse
    {
        $this->courses->authorize($course);
        $request->validate(['reason' => ['required', 'string', 'max:300']], ['reason.*' => 'Escribe por qué lo cierras.']);
        $this->board->close($course, $item, $attempt, trim($request->string('reason')->value()));

        return $this->show($course, $item);
    }
}
