<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use App\Modules\Platform\Infrastructure\TeamLeads;
use App\Modules\Teachers\Domain\Events\PresentationAnswered;
use App\Shared\Leads\LeadBook;
use App\Shared\Leads\LeadWork;

/** Una institución leyó la presentación de un docente y quiere saber más: entra al CRM con el nombre de quien la presentó. */
final class ReceivePresentation
{
    public function handle(PresentationAnswered $event): void
    {
        (new LeadWork(new LeadBook(new TeamLeads)))->add([
            'name' => $event->name, 'email' => $event->email, 'phone' => $event->phone, 'interest' => $event->institution, 'source' => 'TEACHER', 'origin' => 'PRESENT', 'from_tenant_id' => $event->tenantId, 'consented_at' => now()->toIso8601String(),
            'message' => mb_substr(($event->wants === 'TRIAL' ? 'Quiere probar 30 días.' : 'Pide una demostración.')." Se la presentó {$event->teacher}.".($event->message === null ? '' : "\n{$event->message}"), 0, 1000),
        ]);
    }
}
