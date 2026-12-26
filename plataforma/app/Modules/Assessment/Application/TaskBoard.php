<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Domain\Events\DeadlineExtended;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Una tarea para su docente: quién entregó, quién tiene más plazo y con quién trabaja cada uno. */
final readonly class TaskBoard
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private StudentDirectory $students, private AuditTrail $audit, private TaskTeams $teams, private PublishedTask $published) {}

    /** @return array<string, mixed> */
    public function show(string $courseId, string $itemId): array
    {
        $task = $this->task($courseId, $itemId);
        $ids = $this->courses->students($courseId);
        $people = $this->students->describe($ids);
        $works = DB::table('task_submissions')->where('activity_id', $itemId)->get(['id', 'student_id', 'status', 'submitted_at', 'late_days'])->keyBy('student_id');
        $extensions = DB::table('task_extensions')->where('task_id', $itemId)->get(['student_id', 'due_at', 'reason'])->keyBy('student_id');
        $rows = array_map(function (string $id) use ($people, $works, $extensions): array {
            $work = $works->get($id);
            $extension = $extensions->get($id);

            return ['id' => $id, 'name' => trim(($people[$id]['last_name'] ?? '').', '.($people[$id]['first_name'] ?? ''), ', '), 'status' => $work?->status, 'at' => $work?->submitted_at, 'late_days' => $work->late_days ?? 0,
                'work_id' => $work?->submitted_at === null ? null : $work->id, 'extension' => $extension === null ? null : ['due_at' => $extension->due_at, 'reason' => $extension->reason]];
        }, $ids);
        usort($rows, fn (array $a, array $b): int => mb_strtolower($a['name']) <=> mb_strtolower($b['name']));

        return ['due_at' => $task['due_at'], 'by_team' => $task['by_team'] ?? false, 'late' => $task['late'], 'students' => $rows, 'teams' => $this->teams->list($itemId)];
    }

    /** @param list<string> $studentIds */
    public function extend(string $courseId, string $itemId, array $studentIds, ?string $until, ?string $reason): void
    {
        $task = $this->task($courseId, $itemId);
        $this->inCourse($courseId, $studentIds, 'student_ids');
        if ($until === null) {
            DB::table('task_extensions')->where('task_id', $itemId)->whereIn('student_id', $studentIds)->delete();

            return;
        }
        if ($task['due_at'] === null) {
            throw ValidationException::withMessages(['due_at' => 'Esta tarea no tiene fecha de entrega: no hace falta más plazo.']);
        }
        if (Carbon::parse($until)->lte(Carbon::parse($task['due_at'])) || Carbon::parse($until)->isPast()) {
            throw ValidationException::withMessages(['due_at' => 'Elige una fecha futura, después de la entrega de todos.']);
        }
        $title = $this->courses->items([$itemId])[$itemId]['title'] ?? '';
        DB::transaction(function () use ($courseId, $itemId, $title, $studentIds, $until, $reason): void {
            DB::table('task_extensions')->upsert(array_map(fn (string $id): array => ['tenant_id' => $this->context->tenantId(), 'task_id' => $itemId, 'student_id' => $id, 'due_at' => Carbon::parse($until), 'reason' => $reason,
                'created_by' => $this->context->userId(), 'created_at' => now()], $studentIds), ['tenant_id', 'task_id', 'student_id'], ['due_at', 'reason', 'created_by', 'created_at']);
            foreach ($studentIds as $id) {
                // El motivo no va: puede ser de salud y la auditoría la leen más personas
                $this->audit->note('task.extended', 'person', $id, ['name' => $title, 'course' => $courseId, 'item' => $itemId, 'due_at' => $until]);
            }
        });
        // Entregan un solo trabajo: el plazo de uno es el de su grupo
        $teams = ($task['by_team'] ?? false) ? array_filter($this->teams->list($itemId), fn (array $t): bool => array_intersect($t['members'], $studentIds) !== []) : [];
        event(new DeadlineExtended($courseId, $itemId, $title, array_values(array_unique([...$studentIds, ...array_merge([], ...array_column($teams, 'members'))])), $task['due_at'], Carbon::parse($until)->toIso8601String()));
    }

    /** @param list<array{name: string, members: list<string>}> $teams */
    public function group(string $courseId, string $itemId, array $teams): void
    {
        $this->task($courseId, $itemId);
        $teams = array_values(array_filter($teams, fn (array $t): bool => $t['members'] !== []));
        $all = array_merge([], ...array_column($teams, 'members'));
        if (count(array_unique($all)) !== count($all)) {
            throw ValidationException::withMessages(['teams' => 'Cada alumno va en un solo grupo.']);
        }
        $this->inCourse($courseId, $all, 'teams');
        $this->teams->save($itemId, array_map(fn (array $t, int $i): array => ['name' => trim($t['name']) ?: 'Grupo '.($i + 1), 'members' => $t['members']], $teams, array_keys($teams)));
    }

    /** @param list<string> $studentIds */
    private function inCourse(string $courseId, array $studentIds, string $field): void
    {
        if (array_diff($studentIds, $this->courses->students($courseId)) !== []) {
            throw ValidationException::withMessages([$field => 'Uno de los alumnos ya no está en el curso. Vuelve a abrir la página.']);
        }
    }

    /** @return array<string, mixed> */
    private function task(string $courseId, string $itemId): array
    {
        return $this->published->rules($courseId, $itemId) ?? abort(404);
    }
}
