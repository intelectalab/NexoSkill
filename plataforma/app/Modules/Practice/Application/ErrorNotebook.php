<?php

declare(strict_types=1);

namespace App\Modules\Practice\Application;

use App\Modules\Practice\Domain\Answer;
use App\Modules\Practice\Domain\Events\ErrorCorrected;
use App\Modules\Practice\Domain\LevelState;
use App\Modules\Practice\Domain\Review;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Las preguntas que falló dos veces. Salen de la lista con dos aciertos seguidos a la primera. */
final readonly class ErrorNotebook
{
    public function __construct(private TenantContext $context, private PracticeBank $bank) {}

    /**
     * Lo que falló hace más tiempo va primero. Una pregunta que ya no se puede practicar no aparece.
     *
     * @param  list<string>  $courseIds
     * @param  bool  $only  solo lo de esos cursos, sin el resto del banco general
     * @return list<array{id: string, topic_id: string, topic: string, level: int, stem: string, times: int, streak: int, at: string}>
     */
    public function list(string $studentId, array $courseIds, bool $only = false): array
    {
        $rows = DB::table('error_notebook_entries')->where('user_id', $studentId)->whereNull('resolved_at')->orderBy('updated_at')->get(['question_id', 'times_wrong', 'correct_streak', 'updated_at']);
        $usable = $rows->isEmpty() ? [] : $this->bank->usable(array_values($rows->pluck('question_id')->all()), $courseIds);
        if ($only && $usable !== []) {
            $own = array_filter($this->bank->topics($courseIds), fn (array $t): bool => self::belongs($t, $courseIds));
            $usable = array_filter($usable, fn (array $q): bool => isset($own[$q['topic_id']]));
        }

        return array_values($rows->filter(fn (stdClass $r): bool => isset($usable[$r->question_id]))->map(fn (stdClass $r): array => [
            ...$usable[$r->question_id], 'times' => $r->times_wrong, 'streak' => $r->correct_streak, 'at' => $r->updated_at,
        ])->all());
    }

    /**
     * El tema es de uno de esos cursos, o su docente lo trajo del banco general.
     *
     * @param  array{course_id: string|null, brought_by: list<string>}  $topic
     * @param  list<string>  $courseIds
     */
    public static function belongs(array $topic, array $courseIds): bool
    {
        return in_array($topic['course_id'], $courseIds, true) || array_intersect($courseIds, $topic['brought_by']) !== [];
    }

    /** @return array<string, mixed> la pregunta que falló, lo que respondió y por qué */
    public function show(string $studentId, string $questionId): array
    {
        $item = DB::table('error_notebook_entries')->where('user_id', $studentId)->where('question_id', $questionId)->whereNull('resolved_at')->value('last_wrong_item_id') ?? abort(404);

        return $this->bank->answered($studentId, $item);
    }

    /** @return list<string> lo que toca repasar hoy, aunque ya haya salido del cuaderno */
    public function due(string $studentId): array
    {
        /** @var list<string> */
        return DB::table('error_notebook_entries')->where('user_id', $studentId)->where('review_on', '<=', LearningMap::today())->orderBy('review_on')->pluck('question_id')->all();
    }

    /**
     * De esas preguntas, las que volverán y cuándo.
     *
     * @param  list<string>  $questionIds
     * @return array<string, string> fecha por pregunta
     */
    public function returning(string $studentId, array $questionIds): array
    {
        /** @var array<string, string> */
        return DB::table('error_notebook_entries')->where('user_id', $studentId)->whereIn('question_id', $questionIds)->whereNotNull('review_on')->pluck('review_on', 'question_id')->all();
    }

    /** Lo llama Practice con permiso de servidor. */
    public function record(string $studentId, string $questionId, string $questionItemId, Answer $answer): void
    {
        $today = LearningMap::today();
        if ($answer === Answer::Wrong) {
            $review = (new Review)->after($answer, $today);
            DB::table('error_notebook_entries')->upsert([
                'tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'question_id' => $questionId, 'last_wrong_item_id' => $questionItemId, 'updated_at' => now(), 'review_on' => $review->on, 'review_step' => $review->step,
            ], ['tenant_id', 'user_id', 'question_id'], [
                'last_wrong_item_id', 'updated_at', 'review_on', 'review_step', 'correct_streak' => 0, 'resolved_at' => null, 'times_wrong' => DB::raw('error_notebook_entries.times_wrong + 1'),
            ]);

            return;
        }
        $entry = DB::table('error_notebook_entries')->where('user_id', $studentId)->where('question_id', $questionId);
        $current = (clone $entry)->lockForUpdate()->first(['correct_streak', 'resolved_at', 'review_on', 'review_step']);
        if ($current === null) {
            return;
        }
        // El repaso sigue sus días aunque la pregunta ya haya salido del cuaderno
        $review = (new Review($current->review_step, $current->review_on))->after($answer, $today);
        $entry->update(['review_on' => $review->on, 'review_step' => $review->step]);
        if ($current->resolved_at === null) {
            $streak = $answer === Answer::Clean ? $current->correct_streak + 1 : 0;
            $isOut = $streak >= LevelState::STREAK;
            $entry->update(['correct_streak' => $streak, 'updated_at' => now(), 'resolved_at' => $isOut ? now() : null]);
            $isOut && event(new ErrorCorrected($studentId, $questionId));
        }
    }
}
