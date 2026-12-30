<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Courses\Domain\Events\CoursePublished;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Modules\Sales\Domain\Events\PaymentsCompleted;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/** Terminar algo, recibir una nota o publicar otra versión puede completar el curso de alguien. */
final readonly class WhenSomethingChanges
{
    public function __construct(private TenantContext $context) {}

    public function handle(WorkFinished|GradeChanged|AnswersGraded|CoursePublished|PaymentsCompleted $event): void
    {
        $student = $event instanceof CoursePublished ? null : $event->studentId;
        // Casi siempre no hay nada que mirar: se sabe con una consulta, sin encolar
        $waits = $this->context->elevate(fn (): bool => DB::table('certificate_settings as s')->where('s.course_id', $event->courseId)->where('s.is_enabled', true)
            // A mano o en una fecha no depende de esto; ya repartido, sí le toca a quien termina de pagar
            ->where(fn (Builder $q) => $q->where('s.delivery', 'FINISH')->when($event instanceof PaymentsCompleted, fn (Builder $o) => $o->orWhereNotNull('s.dated_at')))
            ->when($student !== null, fn (Builder $q) => $q->whereNotExists(fn (Builder $c) => $c->from('certificates as c')->whereColumn('c.setting_id', 's.id')->where('c.student_id', $student)))->exists());

        if ($waits) {
            IssueCertificates::dispatch((string) $this->context->tenantId(), $event->courseId, $student)->afterCommit();
        }
    }
}
