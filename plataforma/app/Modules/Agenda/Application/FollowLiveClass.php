<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Participation\Domain\Events\ClassChanged;
use App\Modules\Participation\Domain\Events\ClassJoined;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/** La asistencia de una clase en vivo: se marca sola al entrar a la sala y se mueve si la clase se mueve. */
final readonly class FollowLiveClass
{
    public function __construct(private TenantContext $context, private Sessions $sessions, private MarkArrival $arrivals) {}

    public function joined(ClassJoined $event): void
    {
        $this->context->elevate(function () use ($event): void {
            $sheet = DB::table('attendance_sheets')->where('activity_id', $event->itemId)->where('mode', 'LIVE')->whereNull('closed_at')->where('opens_at', '<=', now())->where('closes_at', '>=', now())->first(['id', 'course_id']);
            if ($sheet !== null && in_array($event->studentId, $this->sessions->expected($sheet->course_id, $event->itemId), true)) {
                $this->arrivals->mark($sheet->id, $event->studentId, 'LIVE');
            }
        });
    }

    public function changed(ClassChanged $event): void
    {
        $this->sessions->follow($event->courseId, $event->itemId);
    }
}
