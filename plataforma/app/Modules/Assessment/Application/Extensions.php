<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Application\Contracts\PersonalDates;
use App\Modules\Questions\Application\Contracts\QuizResults;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Las prórrogas. En un grupo, la de una persona vale para todas: entregan un solo trabajo. */
final readonly class Extensions implements PersonalDates
{
    public function __construct(private TenantContext $context, private QuizResults $quizzes) {}

    public function extended(array $itemIds, ?string $studentId = null): array
    {
        if ($itemIds === []) {
            return [];
        }
        $rows = $this->context->elevate(function () use ($itemIds, $studentId): array {
            $own = DB::table('task_extensions')->whereIn('task_id', $itemIds)->select(['task_id', 'student_id', 'due_at']);
            $team = DB::table('task_extensions as e')->join('tasks as t', 't.id', '=', 'e.task_id')->where('t.by_team', true)->whereIn('e.task_id', $itemIds)
                ->join('task_team_members as a', fn ($j) => $j->on('a.task_id', '=', 'e.task_id')->on('a.student_id', '=', 'e.student_id'))
                ->join('task_team_members as b', 'b.team_id', '=', 'a.team_id')->select(['e.task_id', 'b.student_id', 'e.due_at']);

            return DB::query()->fromSub($own->union($team), 'x')->when($studentId !== null, fn ($q) => $q->where('student_id', $studentId))
                ->groupBy('task_id', 'student_id')->selectRaw('task_id, student_id, max(due_at) as due_at')->get()->all();
        });
        $dates = $this->quizzes->closings($itemIds, $studentId);
        foreach ($rows as $row) {
            $dates[$row->task_id][$row->student_id] = $row->due_at;
        }

        return $dates;
    }

    public function dues(array $items, string $studentId): array
    {
        $own = $this->extended(array_column(array_filter($items, fn (array $i): bool => $i['due_at'] !== null), 'id'), $studentId);

        return array_combine(array_column($items, 'id'), array_map(fn (array $i): ?string => $this->later($i['due_at'], $own[$i['id']][$studentId] ?? null), $items));
    }

    public function closes(array $items, string $studentId): array
    {
        $own = $this->quizzes->closings(array_column(array_filter($items, fn (array $i): bool => $i['closes_at'] !== null), 'id'), $studentId);

        return array_combine(array_column($items, 'id'), array_map(fn (array $i): ?string => $this->later($i['closes_at'], $own[$i['id']][$studentId] ?? null), $items));
    }

    public function later(?string $general, ?string $own): ?string
    {
        return $general === null || $own === null ? $general : (Carbon::parse($own)->gt(Carbon::parse($general)) ? $own : $general);
    }
}
