<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\WorkStore;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * El alumno entrega una tarea. Las reglas salen de la versión publicada y el plazo lo mide el servidor.
 *
 * @phpstan-type Task array{text: string, due_at: string|null, late: string, penalty: float, allow_text: bool, allow_file: bool, types: list<string>, max_files: int, max_mb: int, criteria: list<string>}
 */
final readonly class LearnerTasks
{
    public function __construct(private TenantContext $context, private CourseItems $items, private CourseProgress $progress, private WorkStore $works, private FileCatalog $files, private Gradebook $book, private ChildClassrooms $classrooms) {}

    /** Lo que recibe la docente cuando un niño toca «¡Ya lo hice!»: todavía no escribe ni sube archivos. */
    private const string AT_HOME = 'Lo hizo en casa.';

    /** @return array<string, mixed> */
    public function show(string $studentId, string $courseId, string $itemId): array
    {
        [, $task] = $this->task($studentId, $courseId, $itemId);
        $row = DB::table('task_submissions')->where('activity_id', $itemId)->where('student_id', $studentId)->first();
        $rules = $row?->status === 'GRADED' ? $this->book->rules($courseId) : null;
        // La nota vigente: si el docente la cambió después, esa
        $cell = $rules === null ? null : ($this->book->cells($courseId, $rules, [$studentId])[$studentId][$itemId] ?? null);

        return [
            ...array_diff_key($task, ['weight' => true]),
            'can_submit' => self::refusal($task, $row) === null,
            'is_late' => $row?->status !== 'RETURNED' && self::lateDays($task) > 0,
            'work' => $row === null ? null : [
                'status' => $row->status, 'text' => $row->comment ?? '', 'files' => $this->filesOf($row->id, $studentId), 'submitted_at' => $row->submitted_at, 'late_days' => $row->late_days,
                'feedback' => $row->feedback, 'met' => json_decode($row->criteria_met_json ?? '[]', true),
                'grade' => $rules === null || ($cell['percent'] ?? null) === null ? null : $rules['scale']->show($cell['percent']),
                // Para explicar el descuento: cuánto habría sido a tiempo
                'without_penalty' => $rules === null || $cell === null || $cell['changed'] || $row->grade_percent === $row->final_percent ? null : $rules['scale']->show((float) $row->grade_percent),
            ],
        ];
    }

    /** @return array{id: string, name: string, size: int, mime: string, status: string} */
    public function upload(string $studentId, string $courseId, string $itemId, UploadedFile $file): array
    {
        [, $task] = $this->task($studentId, $courseId, $itemId);
        $this->refuse(self::refusal($task, DB::table('task_submissions')->where('activity_id', $itemId)->where('student_id', $studentId)->first()));
        abort_unless($task['allow_file'], 404);

        return $this->works->storeWork($file, $task['types'], $task['max_mb']);
    }

    /**
     * Guarda un borrador o entrega. Entregar otra vez reemplaza lo anterior, mientras no esté calificada.
     *
     * @param  list<string>  $fileIds
     */
    public function save(string $studentId, string $courseId, string $itemId, string $text, array $fileIds, bool $submit): void
    {
        [$enrollmentId, $task] = $this->task($studentId, $courseId, $itemId);
        $text = $task['allow_text'] ? trim($text) : '';
        $fileIds = $task['allow_file'] ? array_values(array_unique($fileIds)) : [];
        if (count($fileIds) > $task['max_files']) {
            throw ValidationException::withMessages(['file_ids' => "Hasta {$task['max_files']} archivos."]);
        }
        if (count($this->works->ownWork($fileIds, $studentId)) !== count($fileIds)) {
            throw ValidationException::withMessages(['file_ids' => 'Uno de los archivos ya no sirve. Quítalo y súbelo de nuevo.']);
        }
        if ($submit && $text === '' && $fileIds === []) {
            throw ValidationException::withMessages([$task['allow_file'] ? 'file_ids' : 'text' => $task['allow_file'] ? 'Sube tu trabajo antes de entregar.' : 'Escribe tu respuesta antes de entregar.']);
        }

        $this->write($studentId, $courseId, $itemId, $enrollmentId, $task, $text, $fileIds, $submit);
    }

    /** Un niño de kinder avisa que la hizo, sin importar cómo se entregue. Tocar otra vez no cambia nada. */
    public function doneAtHome(string $studentId, string $courseId, string $itemId): void
    {
        [$enrollmentId, $task] = $this->task($studentId, $courseId, $itemId);
        abort_unless($this->context->elevate(fn (): bool => $this->classrooms->isKinderCourse($courseId)), 404);
        $status = DB::table('task_submissions')->where('activity_id', $itemId)->where('student_id', $studentId)->value('status');
        if (! in_array($status, ['SUBMITTED', 'GRADED'], true)) {
            $this->write($studentId, $courseId, $itemId, $enrollmentId, $task, self::AT_HOME, [], true);
        }
    }

    /**
     * @param  Task  $task
     * @param  list<string>  $fileIds
     */
    private function write(string $studentId, string $courseId, string $itemId, string $enrollmentId, array $task, string $text, array $fileIds, bool $submit): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($studentId, $courseId, $itemId, $enrollmentId, $task, $text, $fileIds, $submit): void {
            $tenant = $this->context->tenantId();
            DB::table('task_submissions')->insertOrIgnore(['id' => (string) Str::uuid7(), 'tenant_id' => $tenant, 'enrollment_id' => $enrollmentId, 'student_id' => $studentId, 'course_id' => $courseId, 'activity_id' => $itemId]);
            // Si el docente la está calificando en este momento, uno de los dos espera al otro
            $row = DB::table('task_submissions')->where('activity_id', $itemId)->where('student_id', $studentId)->lockForUpdate()->sole();
            $this->refuse(self::refusal($task, $row));
            if (! $submit && $row->status === 'SUBMITTED') {
                $this->refuse('Ya la entregaste. Para cambiarla, entrégala de nuevo.');
            }

            DB::table('task_submissions')->where('id', $row->id)->update([
                'comment' => $text === '' ? null : $text,
                ...($submit ? [
                    'status' => 'SUBMITTED', 'submitted_at' => now(), 'criteria_met_json' => null,
                    // Una devuelta conserva su marca: el docente pidió el cambio, no se atrasó por eso
                    'late_days' => $row->status === 'RETURNED' ? $row->late_days : self::lateDays($task),
                ] : []),
            ]);
            DB::table('task_submission_files')->where('task_submission_id', $row->id)->delete();
            DB::table('task_submission_files')->insert(array_map(fn (string $id, int $i): array => ['tenant_id' => $tenant, 'task_submission_id' => $row->id, 'file_id' => $id, 'user_id' => $studentId, 'position' => $i + 1],
                $fileIds, array_keys($fileIds)));
            if ($submit) {
                $this->progress->complete($studentId, $courseId, $itemId);
            }
        }));
    }

    /** @return list<array<string, mixed>> los archivos de una entrega, con un enlace para esa persona */
    public function filesOf(string $submissionId, string $personId): array
    {
        /** @var list<string> $ids */
        $ids = DB::table('task_submission_files')->where('task_submission_id', $submissionId)->orderBy('position')->pluck('file_id')->all();
        $described = $this->files->describe($ids);

        return array_values(array_map(fn (string $id): array => [...$described[$id], 'url' => $described[$id]['status'] === 'CLEAN' ? $this->files->temporaryLink($id, $personId) : null],
            array_filter($ids, fn (string $id): bool => isset($described[$id]))));
    }

    /** @return array{string, Task} matrícula y reglas publicadas */
    private function task(string $studentId, string $courseId, string $itemId): array
    {
        $open = $this->items->open($studentId, $courseId, $itemId, 'TASK');
        /** @var Task $task */
        $task = $open['content'];

        return [$open['enrollment_id'], $task];
    }

    /**
     * Por qué ya no se puede entregar, o null si se puede.
     *
     * @param  Task  $task
     */
    private static function refusal(array $task, ?stdClass $row): ?string
    {
        return match (true) {
            $row?->status === 'GRADED' => 'Tu docente ya la calificó.',
            // Devuelta para corregir: se rehace aunque el plazo haya pasado
            $row?->status === 'RETURNED' => null,
            $task['late'] === 'NO' && self::lateDays($task) > 0 => 'El plazo ya venció.',
            default => null,
        };
    }

    /**
     * Cada día empezado cuenta.
     *
     * @param  Task  $task
     */
    private static function lateDays(array $task): int
    {
        return $task['due_at'] === null ? 0 : max(0, (int) ceil(Carbon::parse($task['due_at'])->diffInSeconds(Carbon::now(), false) / 86400));
    }

    private function refuse(?string $message): void
    {
        if ($message !== null) {
            throw new HttpResponseException(new JsonResponse(['code' => 'TASK_CLOSED', 'message' => $message], 409));
        }
    }
}
