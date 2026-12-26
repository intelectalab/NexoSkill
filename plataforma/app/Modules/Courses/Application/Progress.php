<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

final readonly class Progress implements CourseProgress
{
    public function __construct(private TenantContext $context) {}

    public function complete(string $studentId, string $courseId, string $itemId): void
    {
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
    }

    public function attemptsFrom(string $studentId, string $courseId): ?string
    {
        $at = $this->context->elevate(fn (): mixed => DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $studentId)->value('restarted_at'));

        return is_string($at) ? $at : null;
    }
}
