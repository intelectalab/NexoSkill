<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Assessment\Domain\GradingScale;
use App\Modules\Questions\Application\Contracts\QuizResults;
use Illuminate\Support\Facades\DB;

final readonly class FinalGrades implements CourseResults
{
    public function __construct(private Gradebook $book, private QuizResults $quizzes, private Scales $scales) {}

    public function finals(string $courseId, array $studentIds, bool $closing = false): array
    {
        $rules = $this->book->rules($courseId);
        if ($rules === null || $rules['items'] === [] || $studentIds === []) {
            return array_fill_keys($studentIds, ['shown' => null, 'percent' => null, 'passes' => false, 'waiting' => 0]);
        }
        if ($closing) {
            $rules['zero'] = true;
        }
        $finals = [];
        foreach ($this->book->cells($courseId, $rules, $studentIds) as $student => $cells) {
            $percent = $this->book->final($rules, $cells)['percent'];
            $finals[$student] = ['shown' => $percent === null ? null : $rules['scale']->show($percent), 'percent' => $percent, 'passes' => $percent !== null && $rules['scale']->passes($percent),
                'waiting' => count(array_filter($cells, fn (array $c): bool => $c['state'] === 'REVIEW'))];
        }

        return $finals;
    }

    public function graded(string $courseId): array
    {
        return array_map(fn (array $i): array => ['id' => $i['id'], 'type' => $i['type'], 'title' => $i['title']], array_values(array_filter($this->book->rules($courseId)['items'] ?? [], fn (array $i): bool => $i['id'] !== Gradebook::ATTENDANCE)));
    }

    public function attendance(string $courseId, array $studentIds): ?array
    {
        $rules = $this->book->rules($courseId);
        $own = array_values(array_filter($rules['items'] ?? [], fn (array $i): bool => $i['id'] === Gradebook::ATTENDANCE));
        if ($rules === null || $own === []) {
            return null;
        }

        return array_map(fn (array $c): ?string => ($p = $c[Gradebook::ATTENDANCE]['percent']) === null ? null : $rules['scale']->show($p), $this->book->cells($courseId, [...$rules, 'items' => $own], $studentIds));
    }

    public function marks(string $courseId, string $studentId): array
    {
        $rules = $this->book->rules($courseId);

        return $rules === null ? [] : array_map(fn (array $c): array => ['percent' => $c['percent'], 'state' => $c['state']], $this->book->cells($courseId, $rules, [$studentId])[$studentId] ?? []);
    }

    public function table(string $courseId, array $studentIds): array
    {
        $rules = $this->book->rules($courseId);
        if ($rules === null || $rules['items'] === [] || $studentIds === []) {
            return [];
        }

        return array_map(function (array $cells) use ($rules): array {
            $percent = $this->book->final($rules, $cells)['percent'];

            return ['final' => $percent === null ? null : $rules['scale']->show($percent), 'passes' => $percent !== null && $rules['scale']->passes($percent),
                'marks' => array_map(fn (array $i): array => ['title' => $i['title'], 'shown' => ($p = $cells[$i['id']]['percent'] ?? null) === null ? null : $rules['scale']->show($p)], $rules['items'])];
        }, $this->book->cells($courseId, $rules, $studentIds));
    }

    public function summary(string $courseId, array $studentIds): ?array
    {
        $rules = $this->book->rules($courseId);
        if ($rules === null || $rules['items'] === []) {
            return null;
        }
        $scale = $rules['scale'];
        $percents = [];
        foreach ($studentIds === [] ? [] : $this->book->cells($courseId, $rules, $studentIds) as $cells) {
            $percent = $this->book->final($rules, $cells)['percent'];
            $percent === null || $percents[] = (float) $percent;
        }
        sort($percents);
        $n = count($percents);
        $middle = intdiv($n, 2);
        $passing = array_filter($percents, fn (float $p): bool => $scale->passes($p));
        /** @param array<int, float> $some */
        $in = fn (array $some, int $i): int => count(array_filter($some, fn (float $p): bool => min(9, (int) floor($p / 10)) === $i));
        // En el tramo donde cae la nota para aprobar hay de los dos: por eso se cuentan aparte
        $bands = array_map(fn (int $i): array => ['from' => $scale->show($i * 10.0), 'to' => $scale->show(($i + 1) * 10.0), 'passing' => $in($passing, $i), 'count' => $in($percents, $i)], range(0, 9));

        return ['graded' => $n, 'passing' => count($passing),
            'mean' => $n === 0 ? null : $scale->show(array_sum($percents) / $n), 'median' => $n === 0 ? null : $scale->show($n % 2 === 1 ? $percents[$middle] : ($percents[$middle - 1] + $percents[$middle]) / 2),
            'pass' => $scale->show($scale->passPercent), 'bands' => $bands];
    }

    public function passPercent(string $courseId): float
    {
        return (float) ($this->book->rules($courseId)['scale']->passPercent ?? 60.0);
    }

    public function scale(string $courseId): array
    {
        $scale = $this->scaleOf($courseId);

        return ['letters' => array_column($scale->bands, 'label'), 'max' => $scale->max, 'pass' => $scale->show($scale->passPercent)];
    }

    public function floor(string $courseId, string $grade): float
    {
        return $this->scaleOf($courseId)->floor($grade);
    }

    public function shown(string $courseId, float $percent, bool $typed = false): string
    {
        $scale = $this->scaleOf($courseId);

        return $typed ? $scale->input($percent) : $scale->show($percent);
    }

    public function passMark(string $courseId): ?string
    {
        $rules = $this->book->rules($courseId);

        return $rules === null || $rules['items'] === [] ? null : $rules['scale']->show($rules['scale']->passPercent);
    }

    /** Sin publicar todavía no hay reglas: vale la de la institución. */
    private function scaleOf(string $courseId): GradingScale
    {
        return $this->book->rules($courseId)['scale'] ?? $this->scales->get(null);
    }

    public function ungraded(array $courseIds): array
    {
        return ['answers' => count($this->quizzes->toReview($courseIds)), 'tasks' => (int) DB::table('task_submissions as s')->leftJoin('task_team_members as m', fn ($j) => $j->on('m.task_id', '=', 's.activity_id')->on('m.student_id', '=', 's.student_id'))
            // Lo que entregó un grupo se califica una sola vez
            ->whereIn('s.course_id', $courseIds)->where('s.status', 'SUBMITTED')->selectRaw('count(distinct (s.activity_id, s.submitted_at, coalesce(m.team_id, s.student_id))) as total')->value('total')];
    }
}
