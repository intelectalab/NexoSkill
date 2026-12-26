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
    public function __construct(private TenantContext $context, private QuestionList $questions, private ExamPool $pool) {}

    public function unusable(string $courseId, string ...$questionIds): ?array
    {
        $usable = $this->questions->usable($courseId, array_values($questionIds));
        $missing = array_values(array_diff($questionIds, array_keys($usable)));
        if ($missing !== []) {
            return ['questions' => $missing, 'message' => 'Una de las preguntas ya no está disponible. Quítala y elige otra.'];
        }
        // Estos muestran sobre la marcha si acertó: no sirven para evaluar
        $games = array_keys(array_filter($usable, fn (array $q): bool => KindCatalog::get($q['kind']) instanceof Game));

        return $games === [] ? null : ['questions' => $games, 'message' => 'Los juegos y los casos por pasos dicen al momento si acertó: úsalos en una Actividad, no en un cuestionario.'];
    }

    public function topics(string $courseId): array
    {
        return $this->pool->topics($courseId);
    }

    public function shortage(string $courseId, array $picks, array $fixed): ?string
    {
        return $this->pool->shortage($courseId, $picks, $fixed);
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
