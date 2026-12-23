<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\ChallengeBank;
use App\Shared\Tenancy\TenantContext;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** @phpstan-import-type Closed from ChallengeBank */
final readonly class RunChallenge implements ChallengeBank
{
    /** Una respuesta enviada a tiempo puede llegar tarde por la red. */
    private const int TOLERANCE = 15;

    public function __construct(private TenantContext $context, private PracticeQuestions $bank, private Attempts $attempts) {}

    public function topics(?array $courseIds): array
    {
        return $this->asServer(function () use ($courseIds): array {
            $counts = $this->bank->query($courseIds)->groupBy('t.id', 'q.complexity_level')->selectRaw('t.id, q.complexity_level as level, count(*) as n')->get()->groupBy('id');

            return DB::table('skills as t')->join('question_banks as b', 'b.id', '=', 't.bank_id')->whereIn('t.id', $counts->keys()->all())
                ->orderBy('t.unit_title')->orderBy('t.order_index')->orderBy('t.title')->get(['t.id', 't.unit_title', 't.title', 'b.course_id'])
                ->mapWithKeys(fn (stdClass $t): array => [$t->id => [
                    'id' => $t->id, 'unit' => $t->unit_title, 'title' => $t->title, 'course_id' => $t->course_id,
                    'counts' => $counts->get($t->id)?->pluck('n', 'level')->map(fn (mixed $n): int => (int) $n)->all() ?? [],
                ]])->all();
        });
    }

    public function start(string $studentId, string $challengeId, array $topicIds, int $level, array $courseIds, int $size, ?int $minutes): string
    {
        return $this->asServer(function () use ($studentId, $challengeId, $topicIds, $level, $courseIds, $size, $minutes): string {
            $open = fn (): ?string => $this->of($studentId)->where('challenge_id', $challengeId)->where('status', 'IN_PROGRESS')->value('id');
            if (($id = $open()) !== null) {
                return $id;
            }
            $chosen = $this->bank->query($courseIds)->whereIn('t.id', $topicIds)->where('q.complexity_level', $level)->inRandomOrder()->limit($size)->get(['v.id as version_id', 'v.max_points']);
            if ($chosen->count() < $size) {
                Attempts::refuse('NOTHING_TO_PRACTICE', 'Este reto ya no tiene preguntas suficientes.');
            }

            $id = (string) Str::uuid7();
            $now = Carbon::now();
            // Dos pestañas a la vez: gana una, y la otra sigue ese mismo intento
            $created = DB::table('submissions')->insertOrIgnore([
                'id' => $id, 'tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'mode' => 'CHALLENGE', 'challenge_id' => $challengeId, 'level' => $level,
                'started_at' => $now, 'expires_at' => $minutes === null ? null : $now->copy()->addMinutes($minutes),
            ]);
            if ($created === 1) {
                $this->attempts->add($id, $studentId, array_values($chosen->all()));

                return $id;
            }

            return $open() ?? abort(409);
        });
    }

    public function open(string $studentId, string $attemptId): array
    {
        return $this->asServer(function () use ($studentId, $attemptId): array {
            $attempt = $this->of($studentId)->where('id', $attemptId)->first(['id', 'challenge_id', 'status', 'end_reason', 'grade_percent', 'expires_at']) ?? abort(404);
            $items = $this->attempts->items($attemptId);
            $running = $attempt->status === 'IN_PROGRESS';

            return [
                'id' => $attempt->id, 'challenge_id' => $attempt->challenge_id, 'finished' => ! $running, 'reason' => $attempt->end_reason,
                'right' => $this->right($attemptId), 'total' => $items->count(), 'percent' => $attempt->grade_percent === null ? null : (float) $attempt->grade_percent,
                'seconds_left' => $running && $attempt->expires_at !== null ? max(0, (int) ceil(Carbon::now()->diffInSeconds(Carbon::parse($attempt->expires_at)))) : null,
                // Al terminar se revisan las que respondió. Las que no, pueden salirle en otro intento
                'questions' => $this->attempts->questions($running ? $items : $items->whereNotNull('answered_at'), $studentId),
            ];
        });
    }

    public function answer(string $studentId, string $attemptId, string $questionItemId, string $key, array $response): array
    {
        return $this->asServer(function () use ($studentId, $attemptId, $questionItemId, $key, $response): array {
            $attempt = $this->of($studentId)->where('id', $attemptId)->lockForUpdate()->first(['id', 'challenge_id', 'status']) ?? abort(404);
            $item = $this->attempts->items($attemptId)->firstWhere('id', $questionItemId) ?? abort(404);
            $done = $this->attempts->respond($attempt, $item, $studentId, $key, $response, once: true);
            $over = DB::table('submissions')->where('id', $attemptId)->value('status') !== 'IN_PROGRESS';

            return ['result' => $done['result'], 'finished' => $over, 'closed' => $over && ! $done['repeated'] ? $this->score($attempt) : null];
        });
    }

    public function finish(string $studentId, string $attemptId): ?array
    {
        return $this->asServer(function () use ($studentId, $attemptId): ?array {
            $attempt = $this->of($studentId)->where('id', $attemptId)->lockForUpdate()->first(['id', 'challenge_id', 'status', 'expires_at']) ?? abort(404);

            return $attempt->status === 'IN_PROGRESS' ? $this->close($attempt) : null;
        });
    }

    public function closeLate(string $studentId): array
    {
        return $this->asServer(fn (): array => array_values($this->of($studentId)->where('status', 'IN_PROGRESS')->where('expires_at', '<', Carbon::now()->subSeconds(self::TOLERANCE))
            ->lockForUpdate()->get(['id', 'challenge_id', 'expires_at'])->map(fn (stdClass $a): array => $this->close($a))->all()));
    }

    public function attempts(string $studentId): array
    {
        return $this->asServer(fn (): array => $this->of($studentId)->groupBy('challenge_id')
            ->selectRaw("challenge_id, count(*) as tries, max(grade_percent) as best, max(id::text) filter (where status = 'IN_PROGRESS') as open")->get()
            ->mapWithKeys(fn (stdClass $a): array => [$a->challenge_id => ['open' => $a->open, 'tries' => (int) $a->tries, 'best' => $a->best === null ? null : (float) $a->best]])->all());
    }

    /** @return Closed */
    private function close(stdClass $attempt): array
    {
        DB::table('submission_items')->where('submission_id', $attempt->id)->whereNull('answered_at')->update(['points_obtained' => 0, 'score_fraction' => 0, 'is_correct' => false]);
        $onTime = $attempt->expires_at === null || Carbon::now()->lt(Carbon::parse($attempt->expires_at));
        DB::table('submissions')->where('id', $attempt->id)->update(['status' => 'IN_REVIEW', 'end_reason' => $onTime ? 'SUBMITTED' : 'TIME', 'finished_at' => $onTime ? now() : $attempt->expires_at]);
        $this->attempts->settle($attempt->id);

        return $this->score($attempt);
    }

    /**
     * En un reto cuentan las que acertó por completo, no los puntos de cada una.
     *
     * @return Closed
     */
    private function score(stdClass $attempt): array
    {
        $percent = round(100 * $this->right($attempt->id) / DB::table('submission_items')->where('submission_id', $attempt->id)->count(), 2);
        DB::table('submissions')->where('id', $attempt->id)->update(['grade_percent' => $percent]);

        return ['challenge_id' => $attempt->challenge_id, 'percent' => $percent];
    }

    private function right(string $attemptId): int
    {
        return DB::table('submission_items')->where('submission_id', $attemptId)->where('is_correct', true)->count();
    }

    private function of(string $studentId): Builder
    {
        return DB::table('submissions')->where('user_id', $studentId)->where('mode', 'CHALLENGE');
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
