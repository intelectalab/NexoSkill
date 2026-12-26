<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

final readonly class WhenGradesChange
{
    public function __construct(private TenantContext $context) {}

    public function handle(WorkFinished|GradeChanged|AnswersGraded $event): void
    {
        // Queda anotado en la misma transacción que la nota: si la cola se cae, el repaso de cada minuto la encuentra
        $waits = $this->context->elevate(fn (): int => DB::table('lti_seats')->where('user_id', $event->studentId)->whereNotNull('lineitem_url')->whereIn('link_id', DB::table('lti_links')->where('course_id', $event->courseId)->select('id'))
            ->update(['next_try_at' => now(), 'tries' => 0]));
        if ($waits > 0) {
            SendScoresJob::dispatch((string) $this->context->tenantId(), $event->courseId, $event->studentId)->afterCommit();
        }
    }
}
