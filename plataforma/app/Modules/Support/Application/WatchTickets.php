<?php

declare(strict_types=1);

namespace App\Modules\Support\Application;

use App\Shared\Desk\TicketDesk;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Los plazos de los tickets de cada institución. */
final class WatchTickets implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 120;

    public int $tries = 1;

    public int $uniqueFor = 300;

    public function handle(TenantContext $context, InstitutionSide $side): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(fn () => DB::transaction(fn () => (new TicketDesk($side))->watch())));
            } catch (Throwable $e) {
                report($e);
            }
        }
    }
}
