<?php

declare(strict_types=1);

namespace App\Modules\Practice\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Practice\Application\Contracts\LevelTests;
use App\Modules\Practice\Domain\Placement;
use App\Modules\Questions\Application\Contracts\LevelBank;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

final readonly class PlacementTests implements LevelTests
{
    /** Repetirla a cada rato enseñaría las preguntas de un curso que todavía no lleva. */
    public const int WAIT_DAYS = 7;

    public function __construct(private TenantContext $context, private LevelBank $bank, private PracticeBank $practice, private CourseDirectory $courses) {}

    public function state(string $studentId, string $category, array $courseIds): array
    {
        [$last, $again] = $this->last($studentId, ['category' => $category]);

        return [
            'ready' => $this->bank->hasEnough($courseIds),
            'last' => $last === null ? null : ['difficulty' => $last->difficulty, 'at' => $last->finished_at],
            'again_on' => $again,
        ];
    }

    /**
     * La última que terminó y, si es de hace poco, desde cuándo puede repetirla.
     *
     * @param  array<string, string>  $about
     * @return array{stdClass|null, string|null}
     */
    private function last(string $studentId, array $about): array
    {
        $last = DB::table('placement_results')->where('user_id', $studentId)->where($about)->whereNotNull('finished_at')->orderByDesc('finished_at')->first(['difficulty', 'finished_at']);
        $again = $last === null ? null : Carbon::parse($last->finished_at)->addDays(self::WAIT_DAYS);

        return [$last, $again?->isFuture() === true ? $again->toIso8601String() : null];
    }

    public function start(string $studentId, string $category, array $courseIds): array
    {
        return $this->begin($studentId, ['category' => $category], $courseIds);
    }

    public function startTopic(string $studentId, string $topicId): array
    {
        $courses = array_keys($this->courses->attended($studentId));
        $topic = $this->practice->topics($courses)[$topicId] ?? null;
        if ($topic === null) {
            throw new HttpResponseException(new JsonResponse(['code' => 'NOTHING_TO_PRACTICE', 'message' => 'Aquí ya no hay preguntas para practicar.'], 409));
        }

        return ['topic' => $topic['title'], ...$this->begin($studentId, ['skill_id' => $topicId], $courses)];
    }

    /**
     * @param  array{category: string}|array{skill_id: string}  $about
     * @param  list<string>  $courseIds
     * @return array{id: string, total: int, answered: int, question: array<string, mixed>|null}
     */
    private function begin(string $studentId, array $about, array $courseIds): array
    {
        return $this->context->elevate(fn (): array => DB::transaction(function () use ($studentId, $about, $courseIds): array {
            // Dos pestañas a la vez: la segunda espera y sigue la misma
            DB::table('learner_profiles')->where('user_id', $studentId)->lockForUpdate()->value('user_id');
            $open = DB::table('placement_results')->where('user_id', $studentId)->where($about)->whereNull('finished_at')->first(['id', 'submission_id']);
            if ($open === null) {
                if ($this->last($studentId, $about)[1] !== null) {
                    throw new HttpResponseException(new JsonResponse(['code' => 'TOO_SOON', 'message' => 'Hiciste esta prueba hace poco. Puedes repetirla a la semana.'], 409));
                }
                $open = (object) ['id' => (string) Str::uuid7(), 'submission_id' => $this->bank->start($studentId, $courseIds, $about['skill_id'] ?? null)];
                DB::table('placement_results')->insert(['id' => $open->id, 'tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, ...$about, 'submission_id' => $open->submission_id]);
            }

            return ['id' => (string) $open->id, ...$this->bank->open($studentId, (string) $open->submission_id)];
        }));
    }

    public function answer(string $studentId, string $testId, string $questionItemId, string $key, array $response): array
    {
        return $this->context->elevate(fn (): array => DB::transaction(function () use ($studentId, $testId, $questionItemId, $key, $response): array {
            $test = DB::table('placement_results')->where('id', $testId)->where('user_id', $studentId)->lockForUpdate()->first(['submission_id', 'skill_id', 'level']) ?? abort(404);
            $attempt = (string) $test->submission_id;
            $right = $this->bank->answer($studentId, $attempt, $questionItemId, $key, $response);
            // Si cerraron el tema a mitad de la prueba, ya no hay nivel que proponer
            $levels = $right === null || $test->skill_id === null ? [] : ($this->practice->topics(array_keys($this->courses->attended($studentId)))[$test->skill_id]['levels'] ?? []);
            $level = $right === null || $levels === [] ? null : ($test->level ?? Placement::level($right, $levels));
            if ($right !== null) {
                DB::table('placement_results')->where('id', $testId)->whereNull('finished_at')->update(['difficulty' => Placement::of($right), 'level' => $level, 'finished_at' => now()]);
            }

            return ['id' => $testId, ...$this->bank->open($studentId, $attempt), 'result' => $right === null ? null : ['right' => $right, 'difficulty' => Placement::of($right), ...($level === null ? [] : ['level' => $level])]];
        }));
    }
}
