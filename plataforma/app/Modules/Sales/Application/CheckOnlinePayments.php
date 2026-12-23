<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Un pago en línea del que se cortó la respuesta: aquí se averigua si se cobró. */
final class CheckOnlinePayments implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 280;

    public int $tries = 1;

    public int $uniqueFor = 300;

    public function handle(TenantContext $context, OnlinePayments $payments): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(fn () => $payments->catchUp()));
            } catch (Throwable $e) {
                // Una institución que falla no detiene a las demás
                report($e);
            }
        }
    }
}
