<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Files\Application\Contracts\WorkStore;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * La foto de lo que un niño de kinder hizo en casa: la toma y la envía su familia, porque él todavía no sube archivos.
 * Corre con permiso de servidor, así que quien llama ya comprobó el vínculo.
 */
final readonly class HomePhotos
{
    public const int MAX = 3;

    private const int MAX_MB = 10;

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private CourseStanding $standing, private CourseItems $items, private ChildClassrooms $classrooms, private LearnerTasks $tasks, private WorkStore $works) {}

    /** @return list<array{id: string, course_id: string, title: string, course: string, due_at: string|null, state: 'PENDING'|'SENT'|'REVIEWED', photos: int, room: bool}> sus tareas de kinder que ya se abrieron */
    public function of(string $studentId): array
    {
        return $this->context->elevate(function () use ($studentId): array {
            $titles = $this->courses->attended($studentId, 'lessons');
            $items = array_values(array_filter($this->standing->items($this->classrooms->kinderOf(array_keys($titles))), fn (array $i): bool => $i['type'] === 'TASK'));
            $sent = DB::table('task_submissions as s')->whereIn('s.activity_id', array_column($items, 'id'))->where('s.student_id', $studentId)
                ->selectRaw('s.activity_id, s.status, (select count(*) from task_submission_files f where f.tenant_id = s.tenant_id and f.task_submission_id = s.id)::int as photos')->get()->keyBy('activity_id');
            $list = [];
            foreach ($items as $item) {
                $row = $sent[$item['id']] ?? null;
                $state = match ($row?->status) {
                    'SUBMITTED' => 'SENT',
                    'GRADED' => 'REVIEWED',
                    default => 'PENDING',
                };
                if ($state === 'PENDING' && $this->items->lockOf($studentId, $item['course_id'], $item['id']) !== null) {
                    continue;
                }
                $photos = (int) ($row->photos ?? 0);
                $list[] = ['id' => $item['id'], 'course_id' => $item['course_id'], 'title' => $item['title'], 'course' => $titles[$item['course_id']], 'due_at' => $item['due_at'],
                    'state' => $state, 'photos' => $photos, 'room' => $state !== 'REVIEWED' && $photos < self::MAX];
            }

            return $list;
        });
    }

    public function add(string $studentId, string $courseId, string $itemId, UploadedFile $photo): void
    {
        $this->context->elevate(function () use ($studentId, $courseId, $itemId, $photo): void {
            // Antes de guardar nada: que la tarea sea suya, de kinder y todavía se reciba. Queda como hecha en casa
            $this->tasks->doneAtHome($studentId, $courseId, $itemId);
            DB::transaction(function () use ($studentId, $itemId, $photo): void {
                $row = DB::table('task_submissions')->where('activity_id', $itemId)->where('student_id', $studentId)->lockForUpdate()->sole(['id', 'status']);
                $files = DB::table('task_submission_files')->where('task_submission_id', $row->id);
                $problem = match (true) {
                    $row->status === 'GRADED' => 'Su maestra ya la revisó.',
                    $files->clone()->count() >= self::MAX => 'Ya enviaste '.self::MAX.' fotos de esta tarea.',
                    default => null,
                };
                if ($problem !== null) {
                    throw ValidationException::withMessages(['file' => $problem]);
                }
                $file = $this->works->storeWork($photo, ['IMAGE'], self::MAX_MB);
                DB::table('task_submission_files')->insert(['tenant_id' => $this->context->tenantId(), 'task_submission_id' => $row->id, 'file_id' => $file['id'], 'user_id' => $studentId, 'position' => (int) $files->clone()->max('position') + 1]);
            });
        });
    }
}
