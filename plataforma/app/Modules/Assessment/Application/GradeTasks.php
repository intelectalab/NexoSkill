<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Assessment\Domain\GradingScale;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Questions\Application\Contracts\QuizResults;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use stdClass;

/** Por calificar: tareas y respuestas abiertas de los cursos que dicta. */
final readonly class GradeTasks
{
    public function __construct(private CourseDirectory $courses, private StudentDirectory $students, private QuizResults $quizzes, private CurrentPerson $person, private Gradebook $book, private LearnerTasks $works) {}

    /** @return list<array<string, mixed>> del más antiguo al más nuevo */
    public function queue(): array
    {
        $courses = $this->courses->taught();
        $tasks = DB::table('task_submissions')->whereIn('course_id', array_keys($courses))->where('status', 'SUBMITTED')->orderBy('submitted_at')->limit(300)
            ->get(['id', 'course_id', 'activity_id as item_id', 'student_id', 'submitted_at as at', 'late_days'])
            ->map(fn (stdClass $t): array => ['kind' => 'TASK', 'answers' => null, ...(array) $t])->all();
        $answers = array_map(fn (array $a): array => ['kind' => 'ANSWERS', 'late_days' => 0, ...$a], $this->quizzes->toReview(array_map(strval(...), array_keys($courses))));

        $all = [...$tasks, ...$answers];
        usort($all, fn (array $a, array $b): int => strcmp((string) $a['at'], (string) $b['at']));
        $people = $this->students->describe(array_values(array_unique(array_column($all, 'student_id'))));
        $items = $this->courses->items(array_values(array_unique(array_column($all, 'item_id'))));

        return array_map(fn (array $w): array => ['id' => $w['id'], 'kind' => $w['kind'], 'at' => $w['at'], 'late_days' => $w['late_days'], 'answers' => $w['answers'],
            'course' => ['id' => $w['course_id'], 'title' => $courses[$w['course_id']]], 'title' => $items[$w['item_id']]['title'] ?? 'Actividad', 'student' => $people[$w['student_id']] ?? null], $all);
    }

    /** @return array<string, mixed> */
    public function show(string $id): array
    {
        [$row, $scale] = $this->authorized($id);
        $task = DB::table('tasks')->where('activity_id', $row->activity_id)->sole(['instructions_json', 'criteria_json', 'due_at', 'late_penalty_pct_per_day']);

        return [
            'id' => $row->id, 'course_id' => $row->course_id, 'item_id' => $row->activity_id, 'title' => $this->courses->items([$row->activity_id])[$row->activity_id]['title'] ?? '',
            'student' => $this->students->describe([$row->student_id])[$row->student_id] ?? null, 'status' => $row->status, 'text' => $row->comment ?? '',
            'files' => $this->works->filesOf($row->id, $this->person->id()), 'submitted_at' => $row->submitted_at, 'late_days' => $row->late_days, 'penalty' => (float) $task->late_penalty_pct_per_day,
            'instructions' => json_decode($task->instructions_json ?? '{}', true)['text'] ?? '', 'criteria' => json_decode($task->criteria_json, true), 'met' => json_decode($row->criteria_met_json ?? '[]', true),
            'feedback' => $row->feedback ?? '', 'grade' => $row->grade_percent === null ? '' : $scale->input((float) $row->grade_percent),
            'final' => $row->final_percent === null ? null : $scale->show((float) $row->final_percent),
            'scale' => ['letters' => array_column($scale->bands, 'label'), 'max' => $scale->max, 'pass' => $scale->show($scale->passPercent)],
        ];
    }

    /** @param list<int> $met los criterios que cumple: son una guía, no suman solos */
    public function grade(string $id, string $grade, ?string $feedback, array $met): void
    {
        [$row, $scale] = $this->authorized($id);
        try {
            $percent = $scale->toPercent($grade);
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['grade' => $e->getMessage()]);
        }
        $perDay = (float) DB::table('tasks')->where('activity_id', $row->activity_id)->value('late_penalty_pct_per_day');

        $this->resolve($row, 'GRADED', fn (stdClass $now): array => [
            'status' => 'GRADED', 'grade_percent' => $percent, 'final_percent' => GradingScale::late($percent, $now->late_days, $perDay), 'grade_label' => $scale->isLetters() ? trim($grade) : null,
            'feedback' => $feedback, 'criteria_met_json' => json_encode($met, JSON_THROW_ON_ERROR), 'graded_by' => $this->person->id(), 'graded_at' => now(),
        ]);
    }

    public function giveBack(string $id, string $feedback): void
    {
        [$row] = $this->authorized($id);
        $this->resolve($row, 'RETURNED', fn (): array => ['status' => 'RETURNED', 'feedback' => $feedback, 'graded_by' => $this->person->id(), 'graded_at' => now()]);
    }

    /**
     * @param  'GRADED'|'RETURNED'  $how
     * @param  \Closure(stdClass): array<string, mixed>  $change
     */
    private function resolve(stdClass $row, string $how, \Closure $change): void
    {
        DB::transaction(function () use ($row, $how, $change): void {
            $now = DB::table('task_submissions')->where('id', $row->id)->lockForUpdate()->sole(['status', 'late_days']);
            if ($now->status !== 'SUBMITTED') {
                throw new HttpResponseException(new JsonResponse(['code' => 'NOT_PENDING', 'message' => $now->status === 'GRADED'
                    ? 'Esta entrega ya tiene nota. Para cambiarla, ve a «Calificaciones» en el curso.' : 'El alumno todavía la está corrigiendo.'], 409));
            }
            DB::table('task_submissions')->where('id', $row->id)->update($change($now));
            event(new GradeChanged($row->course_id, $row->student_id, $row->activity_id, $how));
        });
    }

    /** @return array{stdClass, GradingScale} */
    private function authorized(string $id): array
    {
        $row = DB::table('task_submissions')->where('id', $id)->whereNotNull('submitted_at')->first() ?? abort(404);
        $this->courses->authorize($row->course_id);

        return [$row, ($this->book->rules($row->course_id) ?? abort(404))['scale']];
    }
}
