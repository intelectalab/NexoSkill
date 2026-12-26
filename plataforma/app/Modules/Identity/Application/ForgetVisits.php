<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Las horas de entrada de hace más de 6 meses: el panel no las muestra y no hay por qué guardarlas. */
final class ForgetVisits implements ShouldQueue
{
    use Queueable;

    public const int DAYS = 183;

    public function handle(TenantContext $context): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(fn () => DB::table('visit_hours')->where('visited_on', '<', now()->subDays(self::DAYS)->toDateString())->delete()));
            } catch (Throwable $e) {
                report($e);
            }
        }
    }
}
