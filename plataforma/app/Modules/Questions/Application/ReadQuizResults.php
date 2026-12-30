<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\QuizResults;
use App\Modules\Questions\Domain\AttemptPolicy;
use App\Modules\Questions\Domain\Game;
use App\Modules\Questions\Domain\KindCatalog;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class ReadQuizResults implements QuizResults
{
    /** Con menos entregas, el tiempo de una persona se notaría en la mediana. */
    private const int FOR_MINUTES = 5;

    /** Con menos respuestas, un porcentaje engaña. */
    private const int FOR_PERCENT = 10;

    public function __construct(private TenantContext $context, private QuestionList $questions, private ExamPool $pool) {}

    public function unusable(string $courseId, array $questionIds, bool $games = false): ?array
    {
        $usable = $this->questions->usable($courseId, $questionIds);
        $missing = array_values(array_diff($questionIds, array_keys($usable)));
        if ($missing !== []) {
            return ['questions' => $missing, 'message' => 'Una de las preguntas ya no está disponible. Quítala y elige otra.'];
        }
        if ($games) {
            return null;
        }
        // Estos muestran sobre la marcha si acertó: no sirven para evaluar
        $wrong = array_keys(array_filter($usable, fn (array $q): bool => KindCatalog::get($q['kind']) instanceof Game));

        return $wrong === [] ? null : ['questions' => $wrong, 'message' => 'Los juegos y los casos por pasos dicen al momento si acertó. Quítalos, o en «Sabe cómo le fue» elige «Pregunta por pregunta, sin cambiarla después».'];
    }

    public function topics(string $courseId, bool $games = false): array
    {
        return $this->pool->topics($courseId, $games);
    }

    public function shortage(string $courseId, array $picks, array $fixed, bool $games = false): ?string
    {
        return $this->pool->shortage($courseId, $picks, $fixed, $games);
    }

    public function hashCode(string $code): string
    {
        return ExamAccess::hash($code);
    }

    public function closings(array $itemIds, ?string $studentId = null): array
    {
        if ($itemIds === []) {
            return [];
        }
        $rows = $this->context->elevate(fn (): Collection => DB::table('assessment_exceptions')->whereIn('assessment_id', $itemIds)->whereNotNull('closes_at')
            ->when($studentId !== null, fn ($q) => $q->where('student_id', $studentId))->get(['assessment_id', 'student_id', 'closes_at']));
        $closings = [];
        foreach ($rows as $row) {
            $closings[$row->assessment_id][$row->student_id] = $row->closes_at;
        }

        return $closings;
    }

    public function grades(array $policies, ?array $studentIds): array
    {
        if ($policies === []) {
            return [];
        }
        // Con permiso de servidor: quien llama ya decidió de quién se puede ver la nota
        $rows = $this->context->elevate(fn (): Collection => DB::table('submissions')->whereIn('course_item_id', array_keys($policies))->where('mode', 'QUIZ')->whereNotIn('status', ['VOIDED', 'EXPIRED'])
            ->when($studentIds !== null, fn ($q) => $q->whereIn('user_id', $studentIds ?? []))
            ->orderBy('attempt_number')->get(['course_item_id', 'user_id', 'status', 'grade_percent']));

        $grades = [];
        foreach ($rows->groupBy(['course_item_id', 'user_id']) as $itemId => $students) {
            foreach ($students as $studentId => $attempts) {
                /** @var Collection<int, stdClass> $attempts */
                $done = array_values($attempts->whereNotNull('grade_percent')->map(fn (stdClass $a): float => (float) $a->grade_percent)->all());
                $state = $attempts->contains('status', 'IN_REVIEW') ? 'REVIEW' : ($done === [] ? 'OPEN' : 'DONE');
                $grades[(string) $itemId][(string) $studentId] = ['state' => $state, 'percent' => $state === 'DONE' ? AttemptPolicy::from($policies[$itemId])->pick($done) : null];
            }
        }

        /** @var array<string, array<string, array{percent: float|null, state: string}>> */
        return $grades;
    }

    public function hasAttempts(array $itemIds): bool
    {
        return DB::table('submissions')->whereIn('assessment_id', $itemIds)->exists();
    }

    public function advance(array $itemIds): array
    {
        if ($itemIds === []) {
            return [];
        }

        return $this->context->elevate(function () use ($itemIds): array {
            $attempts = DB::table('submissions')->whereIn('course_item_id', $itemIds)->where('mode', 'QUIZ')->where('status', '<>', 'VOIDED')->groupBy('course_item_id', 'user_id')
                ->selectRaw("course_item_id, user_id, bool_or(status <> 'IN_PROGRESS') as done, max(id::text) filter (where status = 'IN_PROGRESS') as open")->get();
            $answered = DB::table('submission_items')->whereIn('submission_id', $attempts->pluck('open')->filter()->all())->groupBy('submission_id')
                ->selectRaw('submission_id, count(*) filter (where draft_json is not null or answered_at is not null) as answered')->pluck('answered', 'submission_id');
            $people = $except = $minutes = [];
            foreach ($attempts as $row) {
                $people[(string) $row->course_item_id][(string) $row->user_id] = ['done' => (bool) $row->done, 'answered' => (int) ($answered[$row->open] ?? 0)];
            }
            foreach (DB::table('submissions')->whereIn('course_item_id', $itemIds)->where('mode', 'QUIZ')->whereIn('status', ['FINISHED', 'IN_REVIEW'])->groupBy('course_item_id')->havingRaw('count(distinct user_id) >= ?', [self::FOR_MINUTES])
                ->selectRaw('course_item_id, percentile_cont(0.5) within group (order by extract(epoch from finished_at - started_at)) as seconds')->get() as $row) {
                $minutes[(string) $row->course_item_id] = (int) ceil((float) $row->seconds / 60);
            }
            foreach (DB::table('assessment_exceptions')->whereIn('assessment_id', $itemIds)->get(['assessment_id', 'student_id', 'extra_percent', 'extra_attempts']) as $row) {
                $except[(string) $row->assessment_id][(string) $row->student_id] = ['percent' => (int) $row->extra_percent, 'attempts' => (int) $row->extra_attempts];
            }

            return array_combine($itemIds, array_map(fn (string $id): array => ['minutes' => $minutes[$id] ?? null, 'people' => $people[$id] ?? [], 'except' => $except[$id] ?? []], $itemIds));
        });
    }

    public function outcome(string $itemId): array
    {
        return $this->context->elevate(function () use ($itemId): array {
            $first = DB::table('submissions')->where('course_item_id', $itemId)->where('mode', 'QUIZ')->whereIn('status', ['FINISHED', 'IN_REVIEW'])->orderBy('attempt_number')->get(['id', 'user_id', 'status', 'grade_percent'])->unique('user_id');
            $graded = $first->whereNotNull('grade_percent');
            $hardest = DB::table('submission_items as i')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')->whereIn('i.submission_id', $first->pluck('id')->all())->whereNotNull('i.score_fraction')
                ->groupBy('v.question_id')->havingRaw('count(*) >= ?', [self::FOR_PERCENT])->selectRaw('v.question_id, round(100 * (1 - avg(greatest(i.score_fraction, 0))))::int as failed')->orderByDesc('failed')->first();

            return ['finished' => $first->count(), 'waiting' => $first->where('status', 'IN_REVIEW')->count(), 'average' => $graded->isEmpty() ? null : (float) $graded->avg('grade_percent'),
                'hardest' => $hardest === null || $hardest->failed === 0 ? null : ['question' => $hardest->question_id, 'failed' => $hardest->failed]];
        });
    }

    public function inProgress(string $studentId, string $itemId): bool
    {
        return DB::table('submissions')->where('user_id', $studentId)->where('course_item_id', $itemId)->where('mode', 'QUIZ')->where('status', 'IN_PROGRESS')->exists();
    }

    public function toReview(array $courseIds): array
    {
        return array_values(DB::table('manual_reviews as r')->join('submission_items as i', 'i.id', '=', 'r.submission_item_id')->join('submissions as s', 's.id', '=', 'i.submission_id')
            ->whereNull('r.released_at')->whereIn('s.course_id', $courseIds)->groupBy('s.id', 's.course_id', 's.course_item_id', 's.user_id')->orderBy('at')->limit(300)
            ->get(['s.id', 's.course_id', 's.course_item_id', 's.user_id', DB::raw('count(*) as answers'), DB::raw('max(coalesce(s.finished_at, i.answered_at)) as at')])
            ->map(fn (stdClass $r): array => ['id' => $r->id, 'course_id' => $r->course_id, 'item_id' => $r->course_item_id, 'student_id' => $r->user_id, 'answers' => (int) $r->answers, 'at' => $r->at])->all());
    }
}
