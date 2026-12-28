<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Cierra las lecturas que se quedaron a medias y borra los archivos que nadie guardó. */
final class TendReadings implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $uniqueFor = 280;

    public function handle(TenantContext $context, Readings $readings): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate($readings->tend(...)));
            } catch (Throwable $e) {
                // Una institución que falla no detiene a las demás
                report($e);
            }
        }
    }
}
