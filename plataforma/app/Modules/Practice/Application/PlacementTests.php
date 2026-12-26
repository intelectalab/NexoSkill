<?php

declare(strict_types=1);

namespace App\Modules\Practice\Application;

use App\Modules\Practice\Application\Contracts\LevelTests;
use App\Modules\Practice\Domain\Placement;
use App\Modules\Questions\Application\Contracts\LevelBank;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class PlacementTests implements LevelTests
{
    /** Repetirla a cada rato enseñaría las preguntas de un curso que todavía no lleva. */
    private const int WAIT_DAYS = 7;

    public function __construct(private TenantContext $context, private LevelBank $bank) {}

    public function state(string $studentId, string $category, array $courseIds): array
    {
        $last = DB::table('placement_results')->where('user_id', $studentId)->where('category', $category)->whereNotNull('finished_at')->orderByDesc('finished_at')->first(['difficulty', 'finished_at']);
        $again = $last === null ? null : Carbon::parse($last->finished_at)->addDays(self::WAIT_DAYS);

        return [
            'ready' => $this->bank->hasEnough($courseIds),
            'last' => $last === null ? null : ['difficulty' => $last->difficulty, 'at' => $last->finished_at],
            'again_on' => $again?->isFuture() === true ? $again->toIso8601String() : null,
        ];
    }

    public function start(string $studentId, string $category, array $courseIds): array
    {
        return $this->context->elevate(fn (): array => DB::transaction(function () use ($studentId, $category, $courseIds): array {
            // Dos pestañas a la vez: la segunda espera y sigue la misma
            DB::table('learner_profiles')->where('user_id', $studentId)->lockForUpdate()->value('user_id');
            $open = DB::table('placement_results')->where('user_id', $studentId)->where('category', $category)->whereNull('finished_at')->first(['id', 'submission_id']);
            if ($open === null) {
                if ($this->state($studentId, $category, $courseIds)['again_on'] !== null) {
                    throw new HttpResponseException(new JsonResponse(['code' => 'TOO_SOON', 'message' => 'Hiciste esta prueba hace poco. Puedes repetirla a la semana.'], 409));
                }
                $open = (object) ['id' => (string) Str::uuid7(), 'submission_id' => $this->bank->start($studentId, $courseIds)];
                DB::table('placement_results')->insert(['id' => $open->id, 'tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'category' => $category, 'submission_id' => $open->submission_id]);
            }

            return ['id' => (string) $open->id, ...$this->bank->open($studentId, (string) $open->submission_id)];
        }));
    }

    public function answer(string $studentId, string $testId, string $questionItemId, string $key, array $response): array
    {
        return $this->context->elevate(fn (): array => DB::transaction(function () use ($studentId, $testId, $questionItemId, $key, $response): array {
            $attempt = (string) (DB::table('placement_results')->where('id', $testId)->where('user_id', $studentId)->lockForUpdate()->value('submission_id') ?? abort(404));
            $right = $this->bank->answer($studentId, $attempt, $questionItemId, $key, $response);
            if ($right !== null) {
                DB::table('placement_results')->where('id', $testId)->whereNull('finished_at')->update(['difficulty' => Placement::of($right), 'finished_at' => now()]);
            }

            return ['id' => $testId, ...$this->bank->open($studentId, $attempt), 'result' => $right === null ? null : ['right' => $right, 'difficulty' => Placement::of($right)]];
        }));
    }
}
