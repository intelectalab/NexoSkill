<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Application;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Modules\Practice\Domain\Events\ErrorCorrected;
use App\Modules\Practice\Domain\Events\LevelMastered;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/** Terminar algo, recibir una nota o dominar un nivel puede completar una insignia. */
final readonly class WhenSomeoneAdvances
{
    public function __construct(private TenantContext $context, private Awards $awards) {}

    public function handle(WorkFinished|GradeChanged|AnswersGraded|LevelMastered|ErrorCorrected $event): void
    {
        $waits = $this->context->elevate(function () use ($event): bool {
            if ($event instanceof LevelMastered) {
                $this->awards->level($event->studentId, $event->topicId, $event->level);
            }

            if ($event instanceof ErrorCorrected) {
                $this->awards->corrected($event->studentId, $event->questionId);
            }

            // Casi siempre no hay nada que mirar: se sabe con una consulta, sin encolar
            return DB::table('badges as b')->whereNotNull('rule')->where('is_active', true)->whereNull('archived_at')
                ->whereNotExists(fn (Builder $q) => $q->from('user_badges as u')->whereColumn('u.badge_id', 'b.id')->where('u.user_id', $event->studentId))->exists();
        });
        if ($waits) {
            AwardBadges::dispatch((string) $this->context->tenantId(), $event->studentId)->afterCommit();
        }
    }
}
