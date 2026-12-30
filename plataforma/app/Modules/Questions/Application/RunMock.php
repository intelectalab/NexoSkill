<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\MockBank;
use App\Shared\Tenancy\TenantContext;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Elige las preguntas de un simulacro y lee sus resultados. Guardar, entregar y corregir es de RunQuiz.
 *
 * @phpstan-import-type Area from MockBank
 * @phpstan-import-type Score from MockBank
 * @phpstan-import-type AreaScore from MockBank
 */
final readonly class RunMock implements MockBank
{
    private const array LEVELS = ['ANY' => [1, 2, 3, 4, 5], 'BASIC' => [1, 2], 'MIDDLE' => [2, 3], 'HIGH' => [4, 5]];

    public function __construct(private TenantContext $context, private PracticeQuestions $bank, private Attempts $attempts, private RunQuiz $quiz) {}

    public function topics(?array $courseIds): array
    {
        return $this->asServer(fn (): array => $this->bank->topics($courseIds, exam: true));
    }

    public function unfit(array $questionIds, ?string $courseId): array
    {
        $good = $questionIds === [] ? [] : $this->asServer(fn (): array => $this->bank->query(self::courses($courseId), exam: true)->whereIn('q.id', $questionIds)->pluck('q.id')->all());

        return array_values(array_diff($questionIds, $good));
    }

    public function shortage(array $areas, ?string $courseId): ?array
    {
        $pools = $this->asServer(fn (): array => $this->pools($areas, $courseId));
        $ids = array_map(fn (Collection $pool): array => $pool->pluck('id')->all(), $pools);
        foreach ($areas as $k => $area) {
            $needs = $area['count'];
            if ($area['questions'] === []) {
                // En el peor caso, las otras áreas al azar se llevan antes las que comparten
                foreach ($areas as $j => $other) {
                    $needs += $j === $k || $other['questions'] !== [] ? 0 : min($other['count'], count(array_intersect($ids[$k], $ids[$j])));
                }
            }
            if (count($ids[$k]) < $needs) {
                return ['area' => $k, 'has' => count($ids[$k]), 'needs' => $needs];
            }
        }

        return null;
    }

    public function sample(array $areas, ?string $courseId, string $personId): array
    {
        return $this->asServer(function () use ($areas, $courseId, $personId): array {
            $names = array_column($areas, 'name', 'id');
            $chosen = $this->draw($areas, $courseId);
            $versions = DB::table('question_versions as v')->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')->whereIn('v.id', array_column($chosen, 'version_id'))
                ->get(['v.id', 'v.question_id', 'v.kind', 'v.max_points as rubric', 'v.prompt_json', 's.answer_key_json', 's.distractor_feedback_json', 's.hints_json', 's.explanation_text'])->keyBy('id');

            return array_map(function (stdClass $q) use ($names, $versions, $personId): array {
                $version = $versions[$q->version_id] ?? abort(404);
                $version->seed = random_int(1, PHP_INT_MAX);

                return ['id' => $q->id, 'area' => $names[$q->area_code], 'kind' => $version->kind, 'prompt' => $this->attempts->prompt($version, $personId)];
            }, $chosen);
        });
    }

    public function start(string $studentId, string $mockId, ?string $courseId, array $areas, float $penalty, int $minutes, ?int $attempts, ?string $closesAt): string
    {
        $this->closeLate($studentId);

        return $this->asServer(function () use ($studentId, $mockId, $courseId, $areas, $penalty, $minutes, $attempts, $closesAt): string {
            $mine = $this->of($studentId)->where('mock_exam_id', $mockId)->orderBy('attempt_number')->get(['id', 'status', 'attempt_number']);
            $open = $mine->firstWhere('status', 'IN_PROGRESS');
            if ($open !== null) {
                return $open->id;
            }
            if ($attempts !== null && $mine->count() >= $attempts) {
                Attempts::refuse('NO_ATTEMPTS', 'Ya usaste todos tus intentos.');
            }
            $chosen = $this->draw($areas, $courseId);
            if (count($chosen) < array_sum(array_column($areas, 'count'))) {
                Attempts::refuse('NOT_ENOUGH_QUESTIONS', 'Este simulacro se quedó sin preguntas suficientes. Avísale a tu docente.');
            }

            $id = (string) Str::uuid7();
            $now = Carbon::now();
            $ends = $now->copy()->addMinutes($minutes);
            // Dos pestañas a la vez: gana una, y la otra sigue ese mismo intento
            $created = DB::table('submissions')->insertOrIgnore([
                'id' => $id, 'tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'mode' => 'MOCK', 'mock_exam_id' => $mockId, 'penalty' => $penalty,
                'attempt_number' => (int) $mine->max('attempt_number') + 1, 'started_at' => $now, 'expires_at' => $closesAt === null ? $ends : min($ends, Carbon::parse($closesAt)),
            ]);
            if ($created === 1) {
                $this->attempts->add($id, $studentId, $chosen);

                return $id;
            }

            return $this->of($studentId)->where('mock_exam_id', $mockId)->where('status', 'IN_PROGRESS')->value('id') ?? abort(409);
        });
    }

    public function mockOf(string $studentId, string $attemptId): string
    {
        return $this->context->elevate(fn (): string => $this->of($studentId)->where('id', $attemptId)->value('mock_exam_id') ?? abort(404));
    }

    public function show(string $studentId, string $attemptId, bool $answers): array
    {
        $this->closeLate($studentId);

        return $this->context->elevate(function () use ($studentId, $attemptId, $answers): array {
            $attempt = $this->of($studentId)->where('id', $attemptId)
                ->first(['id', 'mock_exam_id', 'attempt_number', 'status', 'end_reason', 'grade_percent', 'expires_at', 'finished_at', 'started_at', 'points_obtained', 'points_max']) ?? abort(404);
            // Con otro intento abierto podría copiarlas: el azar puede repetir una pregunta
            $free = $this->of($studentId)->where('mock_exam_id', $attempt->mock_exam_id)->where('status', 'IN_PROGRESS')->doesntExist();

            return [
                'paper' => $this->quiz->paper($attempt, $studentId, $answers && $free),
                'score' => $attempt->status === 'FINISHED' ? $this->scores(collect([$attempt]))[$attempt->id] : null,
            ];
        });
    }

    public function attempts(string $studentId): array
    {
        $this->closeLate($studentId);

        return $this->context->elevate(fn (): array => $this->of($studentId)->orderBy('attempt_number')->get(['id', 'mock_exam_id', 'attempt_number', 'status', 'points_obtained', 'points_max', 'finished_at'])
            ->groupBy('mock_exam_id')->map(fn (Collection $all): array => array_values($all->map(fn (stdClass $a): array => [
                'id' => $a->id, 'number' => $a->attempt_number, 'open' => $a->status === 'IN_PROGRESS', 'finished_at' => $a->finished_at,
                'points' => $a->status === 'FINISHED' ? (float) $a->points_obtained : null, 'max' => $a->status === 'FINISHED' ? (float) $a->points_max : null,
            ])->all()))->all());
    }

    public function results(string $mockId): array
    {
        return $this->context->elevate(function () use ($mockId): array {
            $best = $this->best($mockId);
            $scores = $this->scores($best);

            return $best->mapWithKeys(fn (stdClass $a): array => [$a->user_id => $scores[$a->id]])->all();
        });
    }

    public function hardest(string $mockId): ?array
    {
        return $this->context->elevate(function () use ($mockId): ?array {
            $row = DB::table('submission_items as i')->join('submissions as s', 's.id', '=', 'i.submission_id')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')
                ->where('s.mock_exam_id', $mockId)->where('s.status', 'FINISHED')->groupBy('v.question_id')
                ->selectRaw("v.question_id, max(v.prompt_json->>'stem') as stem, count(*) filter (where i.is_correct is not true) as wrong, count(*) as seen")
                ->orderByDesc('wrong')->orderBy('seen')->orderBy('v.question_id')->first();

            return $row === null || (int) $row->wrong === 0 ? null : ['stem' => (string) $row->stem, 'wrong' => (int) $row->wrong, 'seen' => (int) $row->seen];
        });
    }

    public function rank(string $mockId, string $studentId): ?array
    {
        return $this->context->elevate(function () use ($mockId, $studentId): ?array {
            $best = $this->best($mockId);
            $mine = $best->firstWhere('user_id', $studentId);

            return $mine === null ? null : ['place' => 1 + $best->filter(fn (stdClass $a): bool => (float) $a->points_obtained > (float) $mine->points_obtained)->count(), 'of' => $best->count()];
        });
    }

    public function taken(): array
    {
        return $this->context->elevate(fn (): array => DB::table('submissions')->where('mode', 'MOCK')->groupBy('mock_exam_id')->selectRaw('mock_exam_id, count(distinct user_id) as n')
            ->pluck('n', 'mock_exam_id')->map(fn (mixed $n): int => (int) $n)->all());
    }

    /** @return Collection<int, stdClass> el mejor intento de cada alumno, de mayor a menor. Con igual puntaje, el primero que hizo */
    private function best(string $mockId): Collection
    {
        return DB::table('submissions')->where('mock_exam_id', $mockId)->where('status', 'FINISHED')->orderByDesc('points_obtained')->orderBy('attempt_number')->orderBy('finished_at')
            ->get(['id', 'user_id', 'started_at', 'finished_at', 'points_obtained', 'points_max'])->unique('user_id')->values();
    }

    /**
     * @param  Collection<int, stdClass>  $attempts
     * @return array<string, Score> por intento
     */
    private function scores(Collection $attempts): array
    {
        $areas = DB::table('submission_items')->whereIn('submission_id', $attempts->pluck('id')->all())->groupBy('submission_id', 'area_code')->selectRaw(
            'submission_id, area_code, count(*) as total, count(*) filter (where is_correct) as good, count(*) filter (where answered_at is null) as blank,
             count(*) filter (where answered_at is not null and points_obtained <= 0) as wrong, sum(points_obtained) as points, sum(max_points) as max')->get()->groupBy('submission_id');

        return $attempts->mapWithKeys(fn (stdClass $a): array => [$a->id => [
            'attempt_id' => $a->id, 'points' => (float) $a->points_obtained, 'max' => (float) $a->points_max, 'finished_at' => $a->finished_at,
            'minutes' => max(1, (int) round(Carbon::parse($a->started_at)->diffInMinutes(Carbon::parse($a->finished_at)))),
            'areas' => ($areas->get($a->id) ?? collect())->mapWithKeys(fn (stdClass $r): array => [$r->area_code => [
                'right' => (int) $r->good, 'wrong' => (int) $r->wrong, 'blank' => (int) $r->blank, 'partial' => (int) $r->total - (int) $r->good - (int) $r->wrong - (int) $r->blank,
                'total' => (int) $r->total, 'points' => (float) $r->points, 'max' => (float) $r->max,
            ]])->all(),
        ]])->all();
    }

    /**
     * Las preguntas que puede usar cada área. Lo elegido a mano en una no sale al azar en otra.
     *
     * @param  list<Area>  $areas
     * @return list<Collection<int, stdClass>>
     */
    private function pools(array $areas, ?string $courseId): array
    {
        $picked = array_merge(...array_column($areas, 'questions'));
        $rows = $this->bank->query(self::courses($courseId), exam: true)
            ->where(fn (Builder $w) => $w->whereIn('q.id', $picked)->orWhereIn('t.id', array_merge(...array_column($areas, 'topics'))))
            ->get(['q.id', 'v.id as version_id', 't.id as topic', 'q.complexity_level as level']);

        return array_map(fn (array $a): Collection => $a['questions'] !== []
            // En el orden en que se eligieron
            ? collect($a['questions'])->map(fn (string $id): ?stdClass => $rows->firstWhere('id', $id))->filter()->values()
            : $rows->filter(fn (stdClass $q): bool => in_array($q->topic, $a['topics'], true) && ($a['level'] === 'ANY' || in_array($q->level, self::LEVELS[$a['level']], true)) && ! in_array($q->id, $picked, true))->values(), $areas);
    }

    /**
     * Las de cada área, sin repetir ninguna y repartidas entre sus temas.
     *
     * @param  list<Area>  $areas
     * @return list<stdClass>
     */
    private function draw(array $areas, ?string $courseId): array
    {
        $taken = [];
        $chosen = [];
        foreach ($this->pools($areas, $courseId) as $k => $pool) {
            $area = $areas[$k];
            if ($area['questions'] === []) {
                $turn = [];
                // La primera de cada tema, después la segunda de cada uno…
                $pool = $pool->reject(fn (stdClass $q): bool => isset($taken[$q->id]))->shuffle()
                    ->sortBy(function (stdClass $q) use (&$turn): int {
                        return $turn[$q->topic] = ($turn[$q->topic] ?? 0) + 1;
                    })->take($area['count'])->shuffle();
            }
            foreach ($pool as $q) {
                $taken[$q->id] = true;
                $chosen[] = (object) ['id' => $q->id, 'version_id' => $q->version_id, 'max_points' => $area['points'], 'area_code' => $area['id']];
            }
        }

        return $chosen;
    }

    /** Entrega lo vencido de este alumno sin esperar a la tarea programada. */
    private function closeLate(string $studentId): void
    {
        $late = $this->context->elevate(fn (): array => $this->of($studentId)->where('status', 'IN_PROGRESS')->where('expires_at', '<', Carbon::now())->pluck('id')->all());
        foreach ($late as $id) {
            $this->quiz->finishLate($id);
        }
    }

    private function of(string $studentId): Builder
    {
        return DB::table('submissions')->where('user_id', $studentId)->where('mode', 'MOCK');
    }

    /** @return list<string> además del banco general */
    private static function courses(?string $courseId): array
    {
        return $courseId === null ? [] : [$courseId];
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $work
     * @return T
     */
    private function asServer(Closure $work): mixed
    {
        return $this->context->elevate(fn () => DB::transaction($work));
    }
}
