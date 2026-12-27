<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Participation\Application\Contracts\ForumActivity;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

/**
 * Calificar un foro: el docente lee lo que escribió cada uno y le pone una sola nota.
 *
 * @phpstan-import-type Rules from Gradebook
 */
final readonly class ForumGrades
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private StudentDirectory $students, private CurrentPerson $person, private Gradebook $book, private ForumActivity $forum) {}

    /** @return array<string, mixed> */
    public function board(string $courseId, string $itemId): array
    {
        $rules = $this->rules($courseId, $itemId);
        $ids = $this->courses->students($courseId);
        $cells = $this->book->cells($courseId, $rules, $ids);
        $counts = $this->forum->written([$itemId], $ids)[$itemId] ?? [];
        $scale = $rules['scale'];
        $described = $this->students->describe($ids);
        $people = array_map(function (string $id, array $p) use ($cells, $itemId, $counts, $scale): array {
            $cell = $cells[$id][$itemId];

            return ['id' => $id, 'name' => trim("{$p['first_name']} {$p['last_name']}"), 'messages' => $counts[$id]['count'] ?? 0, 'state' => $cell['state'], 'changed' => $cell['changed'],
                'grade' => $cell['percent'] === null ? null : $scale->show($cell['percent']), 'by_last' => mb_strtolower("{$p['last_name']} {$p['first_name']}")];
        }, array_keys($described), $described);
        usort($people, fn (array $a, array $b): int => $a['by_last'] <=> $b['by_last']);

        return ['scale' => ['letters' => array_column($scale->bands, 'label'), 'max' => $scale->max, 'pass' => $scale->show($scale->passPercent)],
            'people' => array_map(fn (array $p): array => array_diff_key($p, ['by_last' => true]), $people)];
    }

    /** @return array<string, mixed> lo que escribió una persona, y su nota */
    public function one(string $courseId, string $itemId, string $studentId): array
    {
        $rules = $this->rules($courseId, $itemId);
        abort_unless(in_array($studentId, $this->courses->students($courseId), true), 404);
        $own = DB::table('forum_grades')->where('activity_id', $itemId)->where('student_id', $studentId)->first(['percent', 'feedback']);

        return ['id' => $studentId, 'grade' => $own === null ? '' : $rules['scale']->input((float) $own->percent), 'feedback' => $own->feedback ?? '', 'messages' => $this->forum->messages($itemId, $studentId)];
    }

    public function grade(string $courseId, string $itemId, string $studentId, string $grade, ?string $feedback): void
    {
        $rules = $this->rules($courseId, $itemId);
        abort_unless(in_array($studentId, $this->courses->students($courseId), true), 404);
        try {
            $percent = $rules['scale']->toPercent($grade);
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['grade' => $e->getMessage()]);
        }
        if ($this->book->cells($courseId, $rules, [$studentId])[$studentId][$itemId]['changed']) {
            throw new HttpResponseException(new JsonResponse(['code' => 'CHANGED_BY_HAND', 'message' => 'Esta nota se cambió a mano. Para volver a cambiarla, ve a «Calificaciones» en el curso.'], 409));
        }
        DB::transaction(function () use ($courseId, $itemId, $studentId, $percent, $feedback): void {
            DB::table('forum_grades')->upsert(['tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'activity_id' => $itemId, 'student_id' => $studentId,
                'percent' => $percent, 'feedback' => $feedback, 'graded_by' => $this->person->id(), 'graded_at' => now()], ['tenant_id', 'activity_id', 'student_id'], ['percent', 'feedback', 'graded_by', 'graded_at']);
            event(new GradeChanged($courseId, $studentId, $itemId, 'GRADED'));
        });
    }

    /** @return array{grade: string|null, feedback: string, waiting: bool} lo que ve el alumno en su foro */
    public function mine(string $courseId, string $itemId): array
    {
        $me = $this->person->id();
        abort_unless(isset($this->courses->attended($me)[$courseId]), 404);
        $rules = $this->rules($courseId, $itemId);
        $cell = $this->book->cells($courseId, $rules, [$me])[$me][$itemId];

        return ['grade' => $cell['percent'] === null ? null : $rules['scale']->show($cell['percent']), 'waiting' => $cell['state'] === 'REVIEW',
            'feedback' => (string) DB::table('forum_grades')->where('activity_id', $itemId)->where('student_id', $me)->value('feedback')];
    }

    /**
     * Quién escribió en un foro con nota y todavía no la tiene.
     *
     * @param  list<string>  $courseIds
     * @return list<array{course_id: string, item_id: string, student_id: string, at: string}>
     */
    public function waiting(array $courseIds): array
    {
        $found = [];
        $courses = DB::table('course_activities')->whereIn('course_id', $courseIds)->where('type', 'FORUM')->where('settings_json->policy', 'TEACHER')->whereNotNull('section_id')->distinct()->pluck('course_id');
        foreach ($courses as $course) {
            $rules = $this->book->rules($course);
            $items = $rules === null ? [] : array_column(array_filter($rules['items'], fn (array $i): bool => $i['type'] === 'FORUM'), 'id');
            if ($rules === null || $items === []) {
                continue;
            }
            $students = $this->courses->students($course);
            $cells = $this->book->cells($course, ['items' => array_values(array_filter($rules['items'], fn (array $i): bool => $i['type'] === 'FORUM'))] + $rules, $students);
            foreach ($this->forum->written($items, $students) as $item => $people) {
                foreach ($people as $student => $wrote) {
                    if ($cells[$student][$item]['state'] === 'REVIEW') {
                        $found[] = ['course_id' => $course, 'item_id' => $item, 'student_id' => $student, 'at' => $wrote['at']];
                    }
                }
            }
        }
        usort($found, fn (array $a, array $b): int => strcmp($a['at'], $b['at']));

        return $found;
    }

    /** @return Rules */
    private function rules(string $courseId, string $itemId): array
    {
        $rules = $this->book->rules($courseId) ?? abort(404);
        abort_unless((array_column($rules['items'], 'type', 'id')[$itemId] ?? null) === 'FORUM', 404);

        return $rules;
    }
}
