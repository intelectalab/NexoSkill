<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseCompletion;
use App\Modules\Courses\Domain\ItemType;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

final readonly class Completions implements CourseCompletion
{
    /** Lo que se puede volver a hacer. Una entrega o lo que publicó con su grupo no se repite: ya está hecho. */
    private const array AGAIN = [ItemType::Page, ItemType::Link, ItemType::File, ItemType::Audio, ItemType::Folder, ItemType::Book, ItemType::Slides, ItemType::Activity, ItemType::Video, ItemType::Quiz];

    public function __construct(private TenantContext $context) {}

    public function titles(array $courseIds): array
    {
        /** @var array<string, string> */
        return $this->context->elevate(fn (): array => DB::table('courses as c')->join('course_versions as v', 'v.id', '=', LastVersion::ofCourse())
            ->whereIn('c.id', $courseIds)->selectRaw("c.id, v.snapshot->'course'->>'title' as title")->pluck('title', 'id')->all());
    }

    public function of(array $courseIds, ?string $studentId = null): array
    {
        $found = [];
        foreach ($courseIds as $courseId) {
            $required = array_flip($this->required($courseId));
            $progress = DB::table('enrollment_progress')->where('course_id', $courseId)->when($studentId !== null, fn ($q) => $q->where('user_id', $studentId))
                ->get(['enrollment_id', 'item_id', 'completed_at'])->filter(fn (object $p): bool => isset($required[$p->item_id]))->groupBy('enrollment_id');
            $people = DB::table('enrollments')->where('course_id', $courseId)->where('status', 'ACTIVE')->when($studentId !== null, fn ($q) => $q->where('student_id', $studentId))
                ->get(['id', 'student_id', 'enrolled_at', 'restarted_at', 'previous_done_at']);
            $found[$courseId] = [];
            foreach ($people as $e) {
                $mine = $progress->get($e->id);
                $done = $mine === null ? 0 : $mine->count();
                $whole = $required !== [] && $done >= count($required);
                /** @var string|null $last */
                $last = $whole ? $mine->max('completed_at') : null;
                $found[$courseId][(string) $e->student_id] = [
                    'percent' => $required === [] ? 0 : min(100, intdiv(100 * $done, count($required))),
                    'enrolled_at' => (string) $e->enrolled_at,
                    'done_at' => $last === null ? $e->previous_done_at : max($last, (string) $e->restarted_at),
                    'before_at' => $last === null ? null : $e->previous_done_at,
                    'again' => $last === null && $e->previous_done_at !== null,
                ];
            }
        }

        return $found;
    }

    public function canBeFinished(string $courseId): bool
    {
        return $this->required($courseId) !== [];
    }

    public function restart(string $courseId, string $studentId): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($courseId, $studentId): void {
            $enrollment = DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $studentId)->where('status', 'ACTIVE')->lockForUpdate()->first(['id']);
            $now = $enrollment === null ? null : $this->of([$courseId], $studentId)[$courseId][$studentId] ?? null;
            // Ya lo empezó otra vez, o todavía no lo termina: no hay nada que reiniciar
            if ($enrollment === null || $now === null || $now['done_at'] === null || $now['again']) {
                return;
            }
            $types = array_map(fn (ItemType $t): string => $t->value, self::AGAIN);
            DB::table('enrollment_progress')->where('enrollment_id', $enrollment->id)->whereIn('item_id', array_column(array_filter($this->items($courseId), fn (array $i): bool => in_array($i['type'], $types, true)), 'id'))->delete();
            DB::table('enrollments')->where('id', $enrollment->id)->update(['previous_done_at' => $now['done_at'], 'restarted_at' => now()]);
        }));
    }

    /** @return list<string> */
    private function required(string $courseId): array
    {
        return array_column(array_filter($this->items($courseId), fn (array $i): bool => $i['required'] && ItemType::from($i['type'])->counts()), 'id');
    }

    /** @return list<array{id: string, type: string, required: bool}> lo que ven los alumnos en la versión publicada */
    private function items(string $courseId): array
    {
        $snapshot = DB::table('courses as c')->join('course_versions as v', 'v.id', '=', LastVersion::ofCourse())->where('c.id', $courseId)->value('v.snapshot');
        /** @var list<array{id: string, type: string, required: bool, hidden: bool}> $items */
        $items = $snapshot === null ? [] : array_merge([], ...array_column(LearnerCourse::decode((string) $snapshot)['sections'], 'items'));

        return array_values(array_filter($items, fn (array $i): bool => ! $i['hidden']));
    }
}
