<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Http;

use App\Modules\Assessment\Application\TaskBoard;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Una tarea publicada, para su docente: entregas, prórrogas y grupos. */
final readonly class TaskController
{
    public function __construct(private TaskBoard $board, private CourseDirectory $courses) {}

    public function show(string $course, string $item): JsonResponse
    {
        $this->courses->authorize($course);

        return new JsonResponse(['data' => $this->board->show($course, $item)]);
    }

    public function extend(Request $request, string $course, string $item): JsonResponse
    {
        $this->courses->authorize($course);
        $request->validate(['student_ids' => ['required', 'array', 'max:500'], 'student_ids.*' => ['uuid', 'distinct'], 'due_at' => ['present', 'nullable', 'date'], 'reason' => ['nullable', 'string', 'max:300']],
            ['student_ids.*' => 'Elige a quién le das más plazo.', 'due_at.*' => 'Elige una fecha y hora.', 'reason.*' => 'El motivo admite hasta 300 letras.']);
        /** @var list<string> $students */
        $students = array_values((array) $request->input('student_ids'));
        $this->board->extend($course, $item, $students, $request->string('due_at')->value() ?: null, trim($request->string('reason')->value()) ?: null);

        return $this->show($course, $item);
    }

    public function group(Request $request, string $course, string $item): JsonResponse
    {
        $this->courses->authorize($course);
        $request->validate(['teams' => ['present', 'array', 'max:200'], 'teams.*.name' => ['present', 'nullable', 'string', 'max:60'], 'teams.*.members' => ['present', 'array', 'max:50'], 'teams.*.members.*' => ['uuid']],
            ['teams.*' => 'Revisa los grupos: el nombre admite hasta 60 letras.']);
        /** @var list<array{name: string|null, members: list<string>}> $teams */
        $teams = array_values((array) $request->input('teams'));
        $this->board->group($course, $item, array_map(fn (array $t): array => ['name' => (string) $t['name'], 'members' => $t['members']], $teams));

        return $this->show($course, $item);
    }
}
