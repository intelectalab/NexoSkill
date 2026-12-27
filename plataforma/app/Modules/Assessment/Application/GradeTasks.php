<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Assessment\Domain\GradingScale;
use App\Modules\Assessment\Domain\Rubric;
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

/**
 * Por calificar: tareas, respuestas abiertas y foros de los cursos que dicta.
 *
 * @phpstan-import-type Criterion from Rubric
 */
final readonly class GradeTasks
{
    public function __construct(private CourseDirectory $courses, private StudentDirectory $students, private QuizResults $quizzes, private CurrentPerson $person, private Gradebook $book, private LearnerTasks $works, private PublishedTask $published, private ForumGrades $forums) {}

    private const int COMMENTS = 20;

    /** @return list<array<string, mixed>> del más antiguo al más nuevo */
    public function queue(): array
    {
        $courses = $this->courses->taught();
        $tasks = DB::table('task_submissions as s')->leftJoin('task_team_members as m', fn ($j) => $j->on('m.task_id', '=', 's.activity_id')->on('m.student_id', '=', 's.student_id'))
            ->leftJoin('task_teams as t', 't.id', '=', 'm.team_id')->whereIn('s.course_id', array_keys($courses))->where('s.status', 'SUBMITTED')->orderBy('s.submitted_at')->orderBy('s.student_id')->limit(300)
            ->get(['s.id', 's.course_id', 's.activity_id as item_id', 's.student_id', 's.submitted_at as at', 's.late_days', 't.id as team_id', 't.name as team'])
            // Lo que entregó un grupo es un solo trabajo
            ->unique(fn (stdClass $t): string => implode('/', [$t->item_id, $t->at, $t->team_id ?? $t->student_id]))
            ->map(fn (stdClass $t): array => ['kind' => 'TASK', 'answers' => null, ...(array) $t])->all();
        $answers = array_map(fn (array $a): array => ['kind' => 'ANSWERS', 'late_days' => 0, 'team' => null, ...$a], $this->quizzes->toReview(array_map(strval(...), array_keys($courses))));

        $forums = array_map(fn (array $f): array => ['kind' => 'FORUM', 'id' => "{$f['item_id']}/{$f['student_id']}", 'late_days' => 0, 'team' => null, 'answers' => null, ...$f],
            array_slice($this->forums->waiting(array_map(strval(...), array_keys($courses))), 0, 300));

        $all = [...$tasks, ...$answers, ...$forums];
        usort($all, fn (array $a, array $b): int => strcmp((string) $a['at'], (string) $b['at']));
        $people = $this->students->describe(array_values(array_unique(array_column($all, 'student_id'))));
        $items = $this->courses->items(array_values(array_unique(array_column($all, 'item_id'))));

        return array_map(fn (array $w): array => ['id' => $w['id'], 'kind' => $w['kind'], 'at' => $w['at'], 'late_days' => $w['late_days'], 'answers' => $w['answers'], 'item_id' => $w['item_id'], 'team' => $w['team'],
            'course' => ['id' => $w['course_id'], 'title' => $courses[$w['course_id']]], 'title' => $items[$w['item_id']]['title'] ?? 'Actividad', 'student' => $people[$w['student_id']] ?? null], $all);
    }

    /** @return array<string, mixed> */
    public function show(string $id): array
    {
        [$row, $scale] = $this->authorized($id);
        $task = $this->rules($row);
        $together = $this->together($row);

        return [
            'id' => $row->id, 'course_id' => $row->course_id, 'item_id' => $row->activity_id, 'title' => $this->courses->items([$row->activity_id])[$row->activity_id]['title'] ?? '',
            'student' => $this->students->describe([$row->student_id])[$row->student_id] ?? null, 'status' => $row->status, 'text' => $row->comment ?? '',
            'files' => $this->works->filesOf($row->id, $this->person->id()), 'submitted_at' => $row->submitted_at, 'late_days' => $row->late_days, 'penalty' => $task['penalty'],
            'instructions' => $task['text'], 'criteria' => $task['criteria'], 'marks' => Rubric::read($row->criteria_met_json, $task['criteria']),
            'team' => $together === [] ? null : ['name' => DB::table('task_team_members as m')->join('task_teams as t', 't.id', '=', 'm.team_id')->where('m.task_id', $row->activity_id)->where('m.student_id', $row->student_id)->value('t.name'),
                'members' => array_values(array_map(fn (array $p): string => trim("{$p['first_name']} {$p['last_name']}"), $this->students->describe(array_column($together, 'student_id'))))],
            'feedback' => $row->feedback ?? '', 'grade' => $row->grade_percent === null ? '' : $scale->input((float) $row->grade_percent),
            'final' => $row->final_percent === null ? null : $scale->show((float) $row->final_percent),
            'scale' => ['letters' => array_column($scale->bands, 'label'), 'bands' => $scale->bands, 'decimals' => $scale->decimals, 'max' => $scale->max, 'pass' => $scale->show($scale->passPercent)],
        ];
    }

    /** @return list<string> lo último que escribió quien hace la petición, para no volver a escribirlo */
    public function comments(): array
    {
        /** @var list<string> */
        return DB::table('task_submissions')->where('graded_by', $this->person->id())->whereNotNull('feedback')->orderByDesc('graded_at')->limit(300)->pluck('feedback')
            ->map(fn (string $f): string => trim($f))->filter()->unique()->take(self::COMMENTS)->values()->all();
    }

    /**
     * @param  list<int>  $met  los criterios sueltos que cumple
     * @param  array<array-key, int>  $levels  el nivel elegido en cada criterio que los tiene. La pantalla propone la suma; la nota la pone el docente
     */
    public function grade(string $id, string $grade, ?string $feedback, array $met, array $levels = []): void
    {
        [$row, $scale] = $this->authorized($id);
        try {
            $percent = $scale->toPercent($grade);
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['grade' => $e->getMessage()]);
        }
        $task = $this->rules($row);
        $marks = json_encode(['marks' => Rubric::marks($task['criteria'], $met, $levels)], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);

        $this->resolve($row, 'GRADED', fn (stdClass $now): array => [
            'status' => 'GRADED', 'grade_percent' => $percent, 'final_percent' => GradingScale::late($percent, $now->late_days, $task['penalty']), 'grade_label' => $scale->isLetters() ? trim($grade) : null,
            'feedback' => $feedback, 'criteria_met_json' => $marks, 'graded_by' => $this->person->id(), 'graded_at' => now(),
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
            foreach ([$row, ...$this->together($row, lock: true)] as $one) {
                DB::table('task_submissions')->where('id', $one->id)->update($change($one));
                event(new GradeChanged($row->course_id, $one->student_id, $row->activity_id, $how));
            }
        });
    }

    /** @return list<stdClass> las entregas de su grupo que son este mismo trabajo y siguen sin calificar */
    private function together(stdClass $row, bool $lock = false): array
    {
        return array_values(DB::table('task_submissions as s')->join('task_team_members as m', fn ($j) => $j->on('m.task_id', '=', 's.activity_id')->on('m.student_id', '=', 's.student_id'))
            ->where('s.activity_id', $row->activity_id)->where('s.id', '<>', $row->id)->where('s.submitted_at', $row->submitted_at)->when($lock || $row->status === 'SUBMITTED', fn ($q) => $q->where('s.status', 'SUBMITTED'))
            ->whereIn('m.team_id', fn ($q) => $q->from('task_team_members')->where('task_id', $row->activity_id)->where('student_id', $row->student_id)->select('team_id'))
            ->orderBy('s.student_id')->when($lock, fn ($q) => $q->lock('for update of s'))->get(['s.id', 's.student_id', 's.late_days'])->all());
    }

    /** @return array{text: string, criteria: list<Criterion>, penalty: float} lo que se publicó; si ya no está en el curso, lo del borrador */
    private function rules(stdClass $row): array
    {
        $published = $this->published->rules($row->course_id, $row->activity_id);
        if ($published !== null) {
            return ['text' => $published['text'], 'criteria' => $published['criteria'], 'penalty' => (float) ($published['late'] === 'PENALTY' ? $published['penalty'] : 0)];
        }
        $task = DB::table('tasks')->where('activity_id', $row->activity_id)->sole(['instructions_json', 'criteria_json', 'late_penalty_pct_per_day']);

        return ['text' => json_decode($task->instructions_json ?? '{}', true)['text'] ?? '', 'criteria' => json_decode($task->criteria_json, true), 'penalty' => (float) $task->late_penalty_pct_per_day];
    }

    /** @return array{stdClass, GradingScale} */
    private function authorized(string $id): array
    {
        $row = DB::table('task_submissions')->where('id', $id)->whereNotNull('submitted_at')->first() ?? abort(404);
        $this->courses->authorize($row->course_id);

        return [$row, ($this->book->rules($row->course_id) ?? abort(404))['scale']];
    }
}
