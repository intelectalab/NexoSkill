<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Courses\Domain\Completion;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Modules\Questions\Application\Contracts\ActivityRunner;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

final readonly class Progress implements CourseProgress
{
    public function __construct(private TenantContext $context) {}

    /** Una nota nueva puede dar por terminado lo que se completa al aprobarlo. */
    public function whenGraded(GradeChanged|AnswersGraded $event): void
    {
        $this->passMark($event->courseId, $event->itemId) === null || $this->complete($event->studentId, $event->courseId, $event->itemId);
    }

    public function complete(string $studentId, string $courseId, string $itemId): bool
    {
        $needed = $this->passMark($courseId, $itemId);
        if ($needed !== null && ! $this->passed($studentId, $courseId, $itemId, $needed['min'])) {
            return false;
        }
        // Lo escribe el servidor: el alumno no puede marcarse avance escribiendo en la base
        $this->context->elevate(function () use ($studentId, $courseId, $itemId): void {
            $enrollment = DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $studentId)->value('id');
            if ($enrollment !== null) {
                DB::table('enrollment_progress')->insertOrIgnore([
                    'tenant_id' => $this->context->tenantId(), 'enrollment_id' => $enrollment, 'course_id' => $courseId, 'user_id' => $studentId, 'item_id' => $itemId,
                ]);
                event(new WorkFinished($courseId, $studentId));
            }
        });

        return true;
    }

    public function needed(string $courseId, string $itemId): ?float
    {
        $mark = $this->passMark($courseId, $itemId);

        return $mark === null ? null : $mark['min'] ?? $this->context->elevate(fn (): float => app(CourseResults::class)->passPercent($courseId));
    }

    /** @return array{min: float|null}|null null: no se completa al aprobarlo; sin mínimo, vale la nota de aprobar del curso */
    private function passMark(string $courseId, string $itemId): ?array
    {
        $found = $this->context->elevate(fn (): mixed => DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->where('c.id', $courseId)
            ->selectRaw("(select i from jsonb_array_elements(v.snapshot->'sections') s, jsonb_array_elements(s->'items') i where i->>'id' = ? limit 1)::text as item", [$itemId])->value('item'));
        /** @var array{completion?: string, min_percent?: float|int|null}|null $item */
        $item = is_string($found) ? json_decode($found, true, flags: JSON_THROW_ON_ERROR) : null;

        return $item === null || ($item['completion'] ?? null) !== Completion::Pass->value ? null : ['min' => isset($item['min_percent']) ? (float) $item['min_percent'] : null];
    }

    private function passed(string $studentId, string $courseId, string $itemId, ?float $min): bool
    {
        // Se pide aquí y no al construirse: el libro de notas también usa el avance
        $results = app(CourseResults::class);
        $mark = $this->context->elevate(fn (): ?array => $results->marks($courseId, $studentId)[$itemId] ?? null);
        if ($mark === null) {
            // Una actividad o un video no están en el libro: vale el mejor de sus intentos
            $best = app(ActivityRunner::class)->best($studentId, [$itemId])[$itemId] ?? null;
            $mark = ['percent' => $best, 'state' => 'DONE'];
        }

        return $mark['percent'] !== null && $mark['state'] !== 'REVIEW' && (float) $mark['percent'] >= ($min ?? $this->context->elevate(fn (): float => $results->passPercent($courseId))) - 1e-9;
    }

    public function attemptsFrom(string $studentId, string $courseId): ?string
    {
        $at = $this->context->elevate(fn (): mixed => DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $studentId)->value('restarted_at'));

        return is_string($at) ? $at : null;
    }
}
