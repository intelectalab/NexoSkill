<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Reparte los cupos que quedaron libres entre quienes esperan. Correr dos veces no avisa dos veces. */
final class AdvanceWaitlists implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 300;

    public int $tries = 1;

    public int $uniqueFor = 600;

    public function handle(TenantContext $context, Waitlist $waitlist): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate($waitlist->advanceAll(...)));
            } catch (Throwable $e) {
                report($e);
            }
        }
    }
}
