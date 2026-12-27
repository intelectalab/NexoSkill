<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Application\Contracts\Deadlines;
use App\Modules\Assessment\Application\Contracts\PersonalDates;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Questions\Application\Contracts\QuizResults;
use DateTimeInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * @phpstan-import-type Person from Deadlines
 * @phpstan-import-type Deadline from Deadlines
 */
final readonly class ReadDeadlines implements Deadlines
{
    public function __construct(private CourseStanding $standing, private CourseDirectory $courses, private PersonalDates $dates, private QuizResults $quizzes, private Gradebook $book, private ForumGrades $forums) {}

    public function between(DateTimeInterface $from, DateTimeInterface $to): array
    {
        $items = array_filter($this->standing->items(array_keys($this->standing->published())), fn (array $i): bool => $i['type'] !== 'LIVE' && self::closing($i) !== null);
        $own = $this->dates->extended(array_column($items, 'id'));
        $in = fn (?string $at): bool => $at !== null && Carbon::parse($at)->betweenIncluded($from, $to);

        return $this->describe(array_values(array_filter($items, fn (array $i): bool => $in(self::closing($i)) || array_filter($own[$i['id']] ?? [], $in) !== [])), $own);
    }

    public function opened(DateTimeInterface $from, DateTimeInterface $to): array
    {
        $items = array_values(array_filter($this->standing->items(array_keys($this->standing->published())), fn (array $i): bool => $i['type'] === 'QUIZ' && $i['opens_at'] !== null && Carbon::parse($i['opens_at'])->betweenIncluded($from, $to)));

        return $this->describe($items, $this->dates->extended(array_column($items, 'id')));
    }

    public function of(string $courseId, string $itemId): ?array
    {
        $items = array_values(array_filter($this->standing->items([$courseId]), fn (array $i): bool => $i['id'] === $itemId));

        return $this->describe($items, $this->dates->extended([$itemId]))[0] ?? null;
    }

    public function outcome(string $courseId, string $itemId): array
    {
        $item = $this->published($courseId)[$itemId] ?? null;
        if (($item['type'] ?? null) !== 'QUIZ') {
            return ['average' => null, 'waiting' => DB::table('task_submissions')->where('activity_id', $itemId)->where('status', 'SUBMITTED')->count(), 'hardest' => null];
        }
        $found = $this->quizzes->outcome($itemId);
        $rules = $this->book->rules($courseId);
        // Una sacada al azar no tiene número: cada quien la vio en otro lugar
        $numbers = array_flip(array_column($item['content']['questions'] ?? [], 'id'));
        $hardest = $found['hardest'];

        return ['average' => $found['average'] === null || $rules === null ? null : $rules['scale']->show($found['average']), 'waiting' => $found['waiting'],
            'hardest' => $hardest === null || ! isset($numbers[$hardest['question']]) ? null : ['number' => $numbers[$hardest['question']] + 1, 'failed' => $hardest['failed']]];
    }

    public function oldestUngraded(array $courseIds): ?string
    {
        $dates = array_filter([DB::table('task_submissions')->whereIn('course_id', $courseIds)->where('status', 'SUBMITTED')->min('submitted_at'), $this->quizzes->toReview($courseIds)[0]['at'] ?? null, $this->forums->waiting($courseIds)[0]['at'] ?? null]);

        return $dates === [] ? null : (string) min($dates);
    }

    /** @param array{due_at: string|null, closes_at: string|null} $item */
    private static function closing(array $item): ?string
    {
        return $item['due_at'] ?? $item['closes_at'];
    }

    /**
     * @param  list<array{course_id: string, id: string, title: string, type: string, opens_at: string|null, closes_at: string|null, due_at: string|null}>  $items
     * @param  array<string, array<string, string>>  $own
     * @return list<Deadline>
     */
    private function describe(array $items, array $own): array
    {
        if ($items === []) {
            return [];
        }
        $titles = $this->standing->published();
        $quizzes = $this->quizzes->advance(array_column(array_filter($items, fn (array $i): bool => $i['type'] === 'QUIZ'), 'id'));
        $tasks = [];
        foreach (DB::table('task_submissions')->whereIn('activity_id', array_column(array_filter($items, fn (array $i): bool => $i['type'] === 'TASK'), 'id'))->get(['activity_id', 'student_id', 'status']) as $work) {
            $tasks[$work->activity_id][$work->student_id] = $work->status;
        }

        $courses = $found = [];
        foreach ($items as $item) {
            $course = $item['course_id'];
            $courses[$course] ??= ['content' => $this->published($course), 'people' => $this->standing->of($course)];
            $content = $courses[$course]['content'][$item['id']]['content'] ?? [];
            $quiz = $quizzes[$item['id']] ?? null;
            /** @var array<string, Person> $people */
            $people = [];
            foreach ($courses[$course]['people'] as $student) {
                $id = $student['student_id'];
                $at = $quiz['people'][$id] ?? null;
                $task = $tasks[$item['id']][$id] ?? null;
                // De una tarea devuelta ya se le avisó, y corregirla no tiene la fecha de todos
                $done = in_array($item['id'], $student['done'], true) || ($at['done'] ?? false) || in_array($task, ['SUBMITTED', 'GRADED', 'RETURNED'], true);
                $except = $quiz['except'][$id] ?? ['percent' => 0, 'attempts' => 0];
                $people[$id] = [
                    'due' => (string) $this->dates->later(self::closing($item), $own[$item['id']][$id] ?? null), 'state' => $done ? 'DONE' : ($at !== null || $task !== null ? 'STARTED' : 'NONE'), 'answered' => $at['answered'] ?? 0,
                    'minutes' => isset($content['minutes']) ? (int) ceil($content['minutes'] * (100 + $except['percent']) / 100) : null, 'attempts' => isset($content['attempts']) ? (int) $content['attempts'] + $except['attempts'] : null,
                ];
            }
            /** @var 'NO'|'YES'|'PENALTY' $late */
            $late = $content['late'] ?? 'NO';
            $found[] = [
                'id' => $item['id'], 'course_id' => $course, 'course' => $titles[$course] ?? '', 'title' => $item['title'], 'kind' => match ($item['type']) {
                    'TASK' => 'TASK', 'QUIZ' => 'QUIZ', default => 'OTHER'
                },
                'opens_at' => $item['opens_at'], 'closes_at' => self::closing($item), 'late' => $late, 'minutes' => $quiz['minutes'] ?? null, 'people' => $people,
                'total' => $item['type'] === 'QUIZ' ? count($content['questions'] ?? []) + (int) array_sum(array_column($content['picks'] ?? [], 'count')) : null,
            ];
        }

        return $found;
    }

    /** @return array<string, array<string, mixed>> por elemento, como lo tienen los alumnos */
    private function published(string $courseId): array
    {
        return array_column(array_merge([], ...array_column($this->courses->published($courseId)['sections'] ?? [], 'items')), null, 'id');
    }
}
