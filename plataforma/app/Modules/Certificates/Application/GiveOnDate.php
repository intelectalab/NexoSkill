<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Da los certificados que se entregan en una fecha. Correr dos veces no da ninguno de más. */
final class GiveOnDate implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 300;

    public int $tries = 1;

    public int $uniqueFor = 600;

    public function handle(TenantContext $context, Issuer $issuer): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(function () use ($issuer): void {
                    foreach ($issuer->due() as $course) {
                        try {
                            $issuer->issue($course);
                        } catch (Throwable $e) {
                            // Un curso con problemas no deja sin certificado a los demás
                            report($e);
                        }
                    }
                }));
            } catch (Throwable $e) {
                report($e);
            }
        }
    }
}
