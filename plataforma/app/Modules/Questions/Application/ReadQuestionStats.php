<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\QuestionStats;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class ReadQuestionStats implements QuestionStats
{
    public function __construct(private TenantContext $context, private Banks $banks) {}

    public function of(array $itemIds, ?array $studentIds, ?string $from = null, ?string $to = null): array
    {
        if ($itemIds === [] || $studentIds === []) {
            return [];
        }

        return $this->context->elevate(function () use ($itemIds, $studentIds, $from, $to): array {
            $first = $this->first($itemIds, $studentIds, $from, $to);
            $grades = $first->pluck('grade_percent', 'id')->map(fn (mixed $g): float => (float) $g);
            $rows = $this->answered($first)
                ->leftJoin('submission_answers as a', fn ($j) => $j->on('a.submission_item_id', '=', 'i.id')->where('a.attempt_number', 1))
                ->join('questions as q', 'q.id', '=', 'v.question_id')->orderBy('i.position')
                ->get(['i.submission_id', 'i.score_fraction', 'v.question_id', 'v.kind', 'v.prompt_json', 'q.skill_id', 'a.response_json'])->groupBy('question_id');
            $of = $first->pluck('course_item_id', 'id');
            $paths = [];

            return array_values($rows->map(function (Collection $all) use ($grades, $of, &$paths): array {
                /** @var stdClass $newest */
                $newest = $all->last();
                $prompt = json_decode($newest->prompt_json, true, flags: JSON_THROW_ON_ERROR);
                $fraction = fn (stdClass $r): float => max(0.0, (float) $r->score_fraction);

                return [
                    'id' => $newest->question_id, 'items' => array_values($all->map(fn (stdClass $r): string => $of[$r->submission_id])->unique()->all()), 'kind' => $newest->kind, 'stem' => (string) $prompt['stem'],
                    'topic' => $paths[$newest->skill_id] ??= implode(' › ', $this->banks->pathOf($newest->skill_id)),
                    'answers' => $all->count(), 'wrong' => $all->filter(fn (stdClass $r): bool => $fraction($r) < 0.995)->count(), 'right' => (int) round(100 * $all->avg($fraction)),
                    'tells' => $all->count() < self::ENOUGH ? null : self::tells(array_values($all->sortBy(fn (stdClass $r): float => $grades[$r->submission_id])->map($fraction)->all())),
                    'chosen' => self::chosen($all, $prompt),
                ];
            })->all());
        });
    }

    public function people(string $questionId, array $itemIds, array $studentIds, ?string $from = null, ?string $to = null): array
    {
        return $this->context->elevate(function () use ($questionId, $itemIds, $studentIds, $from, $to): array {
            $first = $this->first($itemIds, $studentIds, $from, $to);
            $who = $first->pluck('user_id', 'id');
            $wrong = $right = [];
            foreach ($this->answered($first)->where('v.question_id', $questionId)->get(['i.submission_id', 'i.score_fraction']) as $row) {
                (float) $row->score_fraction < 0.995 ? $wrong[$who[$row->submission_id]] = true : $right[$who[$row->submission_id]] = true;
            }

            return ['wrong' => array_map(strval(...), array_keys($wrong)), 'right' => array_map(strval(...), array_keys(array_diff_key($right, $wrong)))];
        });
    }

    public function attempts(array $itemIds, array $studentIds, ?string $from = null, ?string $to = null): array
    {
        $out = [];
        foreach ($this->context->elevate(fn (): Collection => $this->finished($itemIds, $studentIds, $from, $to)->groupBy('course_item_id')
            ->selectRaw('course_item_id, count(distinct user_id) as people, count(*) as attempts, avg(grade_percent) as average, percentile_cont(0.5) within group (order by extract(epoch from finished_at - started_at)) as seconds')->get()) as $row) {
            $out[(string) $row->course_item_id] = ['people' => (int) $row->people, 'attempts' => (int) $row->attempts, 'minutes' => $row->seconds === null ? null : max(1, (int) round((float) $row->seconds / 60)),
                'average' => $row->average === null ? null : round((float) $row->average, 1)];
        }

        return $out;
    }

    /**
     * @param  list<string>  $itemIds
     * @param  list<string>|null  $studentIds
     */
    private function finished(array $itemIds, ?array $studentIds, ?string $from, ?string $to): Builder
    {
        return DB::table('submissions')->whereIn('course_item_id', $itemIds)->when($studentIds !== null, fn (Builder $q) => $q->whereIn('user_id', $studentIds))->whereIn('mode', ['QUIZ', 'LESSON'])->where('status', 'FINISHED')
            ->when($from !== null, fn (Builder $q) => $q->where('finished_at', '>=', $from))->when($to !== null, fn (Builder $q) => $q->where('finished_at', '<', $to));
    }

    /**
     * @param  list<string>  $itemIds
     * @param  list<string>|null  $studentIds
     * @return Collection<int, stdClass> el primer intento de cada persona en cada elemento
     */
    private function first(array $itemIds, ?array $studentIds, ?string $from, ?string $to): Collection
    {
        return $this->finished($itemIds, $studentIds, $from, $to)->orderBy('attempt_number')->get(['id', 'user_id', 'course_item_id', 'grade_percent'])->unique(fn (stdClass $s): string => "$s->course_item_id/$s->user_id")->values();
    }

    /** @param Collection<int, stdClass> $first */
    private function answered(Collection $first): Builder
    {
        return DB::table('submission_items as i')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')->whereIn('i.submission_id', $first->pluck('id')->all())->whereNotNull('i.score_fraction');
    }

    /**
     * Cuánto distingue a quien sabe: lo que acierta el tercio con mejor nota menos lo que acierta el tercio con peor nota.
     *
     * @param  list<float>  $fractions  de la nota más baja a la más alta
     */
    private static function tells(array $fractions): int
    {
        $third = max(1, intdiv(count($fractions), 3));

        return (int) round(100 * (array_sum(array_slice($fractions, -$third)) - array_sum(array_slice($fractions, 0, $third))) / $third);
    }

    /**
     * La opción equivocada más elegida dice qué confunden; si casi todos aciertan, es la correcta.
     *
     * @param  Collection<int, stdClass>  $all
     * @param  array<string, mixed>  $prompt
     * @return array{text: string, percent: int}|null
     */
    private static function chosen(Collection $all, array $prompt): ?array
    {
        $options = array_column(is_array($prompt['options'] ?? null) ? $prompt['options'] : [], 'text', 'id');
        $picked = $all->map(fn (stdClass $r): mixed => json_decode($r->response_json ?? '{}', true)['selected'] ?? null)->filter(fn (mixed $id): bool => is_string($id) && isset($options[$id]))->countBy()->sortDesc();
        $id = $picked->keys()->first();

        return $id === null ? null : ['text' => (string) $options[$id], 'percent' => (int) round(100 * $picked->first() / $all->count())];
    }
}
