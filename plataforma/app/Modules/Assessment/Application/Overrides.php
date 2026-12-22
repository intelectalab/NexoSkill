<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Las notas que un docente cambió a mano. Nunca se editan ni se borran: vale la última, y las anteriores son el historial. */
final readonly class Overrides
{
    public function __construct(private TenantContext $context) {}

    /**
     * @param  list<string>|null  $studentIds  null: todos
     * @return array<string, array<string, float>> porcentaje por elemento y alumno. Quien volvió a su nota original no aparece
     */
    public function current(string $courseId, ?array $studentIds): array
    {
        $rows = $this->context->elevate(fn () => DB::table('gradebook_overrides')->where('course_id', $courseId)
            ->when($studentIds !== null, fn ($q) => $q->whereIn('student_id', $studentIds ?? []))
            ->selectRaw('distinct on (activity_id, student_id) activity_id, student_id, percent')->orderBy('activity_id')->orderBy('student_id')->orderByDesc('created_at')->get());
        $current = [];
        foreach ($rows as $row) {
            if ($row->percent !== null) {
                $current[$row->activity_id][$row->student_id] = (float) $row->percent;
            }
        }

        return $current;
    }

    public function add(string $courseId, string $itemId, string $studentId, ?float $percent, ?float $previous, string $reason): void
    {
        DB::table('gradebook_overrides')->insert(['tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'activity_id' => $itemId, 'student_id' => $studentId,
            'percent' => $percent, 'previous_percent' => $previous, 'reason' => $reason, 'created_by' => $this->context->userId()]);
    }

    /** @return list<stdClass> del cambio más nuevo al más antiguo */
    public function history(string $courseId, string $itemId, string $studentId): array
    {
        return array_values(DB::table('gradebook_overrides')->where('course_id', $courseId)->where('activity_id', $itemId)->where('student_id', $studentId)
            ->orderByDesc('created_at')->get(['percent', 'previous_percent', 'reason', 'created_by', 'created_at'])->all());
    }
}
