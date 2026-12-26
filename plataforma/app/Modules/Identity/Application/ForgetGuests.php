<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Questions\Application\Contracts\GroupFigures;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** A los 90 días de cerrado un enlace se elimina a sus invitados con sus respuestas. Queda el resumen del grupo, sin apodos. */
final class ForgetGuests implements ShouldQueue
{
    use Queueable;

    public int $timeout = 900;

    public int $tries = 1;

    public function handle(TenantContext $context, GroupFigures $figures): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            $context->runForTenant($tenant->id, fn () => $context->elevate(function () use ($figures): void {
                foreach (DB::table('guest_links')->whereNull('forgotten_at')->where('closes_at', '<', now()->subDays(GuestLinks::KEEP_DAYS))->get(['id', 'course_id']) as $link) {
                    try {
                        DB::transaction(function () use ($link, $figures): void {
                            $people = array_values(array_map(strval(...), DB::table('guests')->where('link_id', $link->id)->pluck('user_id')->all()));
                            $summary = ['guests' => count($people), ...$figures->of($link->course_id, $people)];
                            DB::table('guest_links')->where('id', $link->id)->update(['summary_json' => json_encode($summary, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);
                            DB::select('select app.forget_guests(?)', [$link->id]);
                        });
                    } catch (Throwable $e) {
                        // Un enlace que falla no detiene a los demás: se intenta otra vez mañana
                        report($e);
                    }
                }
            }));
        }
    }
}
