<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\LevelBank;
use App\Shared\Tenancy\TenantContext;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class RunLevelTest implements LevelBank
{
    public function __construct(private TenantContext $context, private PracticeQuestions $bank, private Attempts $attempts) {}

    public function hasEnough(array $courseIds): bool
    {
        return $this->asServer(fn (): bool => $this->of($courseIds)->count() >= self::SIZE);
    }

    public function start(string $studentId, array $courseIds, ?string $topicId = null): string
    {
        return $this->asServer(function () use ($studentId, $courseIds, $topicId): string {
            $from = $topicId === null ? $this->of($courseIds) : $this->bank->forStudent($courseIds)->where('t.id', $topicId);
            $all = $from->get(['v.id as version_id', 'v.max_points', 'q.complexity_level'])->shuffle()->sortBy('complexity_level')->values();
            if ($all->count() < self::SIZE) {
                Attempts::refuse('NOTHING_TO_PRACTICE', 'Todavía no hay preguntas suficientes para esta prueba.');
            }
            // Repartidas por todo el banco: la primera, de las más fáciles; la última, de las más difíciles
            $last = $all->count() - 1;
            $chosen = array_map(fn (int $n) => $all[intdiv($n * $last, self::SIZE - 1)] ?? abort(409), range(0, self::SIZE - 1));
            $id = (string) Str::uuid7();
            DB::table('submissions')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'mode' => 'DIAGNOSTIC']);
            $this->attempts->add($id, $studentId, $chosen);

            return $id;
        });
    }

    public function open(string $studentId, string $attemptId): array
    {
        return $this->asServer(function () use ($studentId, $attemptId): array {
            $this->mine($studentId, $attemptId)->exists() || abort(404);
            $items = $this->attempts->items($attemptId);
            $next = $items->whereNull('answered_at')->take(1);

            return ['total' => $items->count(), 'answered' => $items->whereNotNull('answered_at')->count(), 'question' => $this->attempts->questions($next, $studentId)[0] ?? null];
        });
    }

    public function answer(string $studentId, string $attemptId, string $questionItemId, string $key, array $response): ?int
    {
        return $this->asServer(function () use ($studentId, $attemptId, $questionItemId, $key, $response): ?int {
            $attempt = $this->mine($studentId, $attemptId)->lockForUpdate()->first(['id', 'status']) ?? abort(404);
            $item = $this->attempts->items($attemptId)->firstWhere('id', $questionItemId) ?? abort(404);
            $this->attempts->respond($attempt, $item, $studentId, $key, $response, once: true);

            return DB::table('submissions')->where('id', $attemptId)->value('status') === 'IN_PROGRESS' ? null
                : DB::table('submission_items')->where('submission_id', $attemptId)->where('is_correct', true)->count();
        });
    }

    /** @param list<string> $courseIds */
    private function of(array $courseIds): Builder
    {
        // Solo de esos cursos: lo del banco general no dice a qué categoría pertenece
        return $this->bank->query($courseIds)->where(fn (Builder $q) => $q->whereIn('b.course_id', $courseIds)
            ->orWhereIn('q.id', DB::table('course_bank_questions')->whereIn('course_id', $courseIds)->select('question_id')));
    }

    private function mine(string $studentId, string $attemptId): Builder
    {
        return DB::table('submissions')->where('id', $attemptId)->where('user_id', $studentId)->where('mode', 'DIAGNOSTIC');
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
