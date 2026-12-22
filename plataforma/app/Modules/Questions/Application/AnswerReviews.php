<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** El docente califica las respuestas abiertas, los desarrollos y las grabaciones. Al guardar, el alumno ya ve su nota. */
final readonly class AnswerReviews
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private StudentDirectory $students, private CurrentPerson $person, private Attempts $attempts) {}

    /** @return array<string, mixed> */
    public function show(string $attemptId): array
    {
        $attempt = $this->authorized($attemptId);

        return $this->context->elevate(function () use ($attempt): array {
            $reviews = DB::table('manual_reviews')->whereIn('submission_item_id', fn ($q) => $q->select('id')->from('submission_items')->where('submission_id', $attempt->id))
                ->get()->keyBy('submission_item_id');
            $items = $this->attempts->items($attempt->id)->filter(fn (stdClass $i): bool => $reviews->has($i->id));
            abort_if($items->isEmpty(), 404);
            $responses = DB::table('submission_answers')->whereIn('submission_item_id', $items->pluck('id')->all())->pluck('response_json', 'submission_item_id');

            return [
                'id' => $attempt->id, 'course_id' => $attempt->course_id, 'item_id' => $attempt->course_item_id, 'title' => $this->courses->items([$attempt->course_item_id])[$attempt->course_item_id]['title'] ?? null,
                'student' => $this->students->describe([$attempt->user_id])[$attempt->user_id] ?? null, 'attempt' => $attempt->attempt_number, 'at' => $attempt->finished_at ?? $attempt->started_at,
                'percent' => $attempt->grade_percent === null ? null : (float) $attempt->grade_percent,
                'answers' => array_values($items->map(function (stdClass $item) use ($reviews, $responses): array {
                    /** @var stdClass $review */
                    $review = $reviews->get($item->id);
                    $version = Attempts::version($item);
                    /** @var array<array-key, mixed> $response la grabación se pide aparte, solo si quien la abre puede oírla */
                    $response = json_decode((string) $responses[$item->id], true, flags: JSON_THROW_ON_ERROR);

                    return [
                        'id' => $item->id, 'kind' => $item->kind, 'prompt' => $this->attempts->prompt($item, $this->person->id()), 'response' => $response,
                        'model' => $version['secret']['model_answer'] ?? '', 'max' => (float) $item->rubric, 'released' => $review->released_at !== null,
                        'points' => $review->points_awarded === null ? null : (float) $review->points_awarded, 'comment' => $review->comment_text ?? '', 'criteria' => Attempts::criteria($review->criteria_json),
                    ];
                })->all()),
            ];
        });
    }

    /**
     * @param  list<array{id: string, points: float, comment: string|null, met: list<string>}>  $given
     * @param  string|null  $reason  obligatorio si cambia una nota ya puesta
     */
    public function grade(string $attemptId, array $given, ?string $reason): void
    {
        $attempt = $this->authorized($attemptId);

        $this->context->elevate(fn () => DB::transaction(function () use ($attempt, $attemptId, $given, $reason): void {
            // Primero el intento: dos docentes que califican a la vez lo hacen uno después del otro
            $before = DB::table('submissions')->where('id', $attemptId)->lockForUpdate()->value('grade_percent');
            $items = $this->attempts->items($attemptId)->keyBy('id');
            $reviews = DB::table('manual_reviews')->whereIn('submission_item_id', $items->keys()->all())->get()->keyBy('submission_item_id');
            $byId = array_column($given, null, 'id');
            if (array_diff($reviews->keys()->all(), array_keys($byId)) !== [] || array_diff(array_keys($byId), $reviews->keys()->all()) !== []) {
                throw ValidationException::withMessages(['answers' => 'Pon puntaje a todas las respuestas.']);
            }

            $changesGrade = false;
            foreach ($byId as $id => $review) {
                /** @var stdClass $item */
                $item = $items->get($id);
                /** @var stdClass $current */
                $current = $reviews->get($id);
                $max = (float) $item->rubric;
                if ($review['points'] < 0 || $review['points'] > $max) {
                    throw ValidationException::withMessages(["points.$id" => "De 0 a $max puntos."]);
                }
                $changesGrade = $changesGrade || ($current->released_at !== null && (float) $current->points_awarded !== $review['points']);
                $fraction = $review['points'] / $max;
                DB::table('manual_reviews')->where('id', $current->id)->update([
                    'criteria_json' => json_encode(array_map(fn (array $c): array => [...$c, 'met' => in_array($c['id'], $review['met'], true)], Attempts::criteria($current->criteria_json)), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                    'points_awarded' => $review['points'], 'comment_text' => $review['comment'], 'reviewed_by' => $this->person->id(), 'released_at' => $current->released_at ?? now(),
                ]);
                DB::table('submission_items')->where('id', $id)->update(['points_obtained' => round($fraction * (float) $item->max_points, 2), 'score_fraction' => round($fraction, 5), 'is_correct' => $fraction >= 1]);
            }
            if ($changesGrade && $reason === null) {
                throw ValidationException::withMessages(['reason' => 'Escribe por qué cambias una nota que ya pusiste.']);
            }

            $this->attempts->settle($attemptId);
            $after = DB::table('submissions')->where('id', $attemptId)->value('grade_percent');
            if ($changesGrade && $after !== null) {
                DB::table('grade_overrides')->insert(['tenant_id' => $this->context->tenantId(), 'submission_id' => $attemptId, 'previous_percent' => $before, 'new_percent' => $after,
                    'reason' => $reason, 'created_by' => $this->person->id()]);
            }
            event(new AnswersGraded($attempt->course_id, $attempt->user_id, $attempt->course_item_id));
        }));
    }

    private function authorized(string $attemptId): stdClass
    {
        $attempt = DB::table('submissions')->where('id', $attemptId)->whereNotNull('course_id')
            ->first(['id', 'user_id', 'course_id', 'course_item_id', 'attempt_number', 'started_at', 'finished_at', 'grade_percent']) ?? abort(404);
        $this->courses->authorize($attempt->course_id);

        return $attempt;
    }
}
