<?php

declare(strict_types=1);

namespace App\Modules\Practice\Application;

use App\Modules\Practice\Domain\Answer;
use App\Modules\Practice\Domain\LevelState;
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

    /** Lo llama Practice con permiso de servidor. */
    public function record(string $studentId, string $questionId, string $questionItemId, Answer $answer): void
    {
        if ($answer === Answer::Wrong) {
            DB::table('error_notebook_entries')->upsert([
                'tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'question_id' => $questionId, 'last_wrong_item_id' => $questionItemId, 'updated_at' => now(),
            ], ['tenant_id', 'user_id', 'question_id'], [
                'last_wrong_item_id', 'updated_at', 'correct_streak' => 0, 'resolved_at' => null, 'times_wrong' => DB::raw('error_notebook_entries.times_wrong + 1'),
            ]);

            return;
        }
        $entry = DB::table('error_notebook_entries')->where('user_id', $studentId)->where('question_id', $questionId)->whereNull('resolved_at');
        $current = (clone $entry)->lockForUpdate()->value('correct_streak');
        if ($current !== null) {
            $streak = $answer === Answer::Clean ? $current + 1 : 0;
            $entry->update(['correct_streak' => $streak, 'updated_at' => now(), 'resolved_at' => $streak >= LevelState::STREAK ? now() : null]);
        }
    }
}
