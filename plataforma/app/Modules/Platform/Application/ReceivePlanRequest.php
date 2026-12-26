<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use App\Modules\Billing\Domain\Events\PlanWanted;
use App\Modules\Platform\Infrastructure\TeamLeads;
use App\Shared\Leads\LeadBook;
use App\Shared\Leads\LeadWork;
use Illuminate\Support\Facades\DB;

/** Un cliente quiere otro plan: entra al CRM como interesado, ya unido a su institución. */
final class ReceivePlanRequest
{
    public function handle(PlanWanted $event): void
    {
        $students = (int) DB::connection('pgsql_platform')->scalar("select app.plan_used(?, 'STUDENTS')", [$event->tenantId]);
        (new LeadWork(new LeadBook(new TeamLeads)))->add([
            'name' => $event->person, 'email' => $event->email, 'interest' => $event->institution, 'size' => $students ?: null, 'plan' => $event->plan, 'source' => 'MANUAL', 'client_id' => $event->tenantId,
            'message' => "Ya es cliente. Quiere el plan {$event->plan}.".($event->message === '' ? '' : "\n{$event->message}"),
        ]);
    }
}
