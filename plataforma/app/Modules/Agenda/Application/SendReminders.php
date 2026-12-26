<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Agenda\Domain\Events\ReminderCame;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Avisa los recordatorios a su hora. Si el servidor estuvo detenido más de un día, los viejos ya no se avisan. */
final class SendReminders implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 120;

    public int $tries = 1;

    public int $uniqueFor = 300;

    public function handle(TenantContext $context): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(fn () => DB::transaction(self::remind(...))));
            } catch (Throwable $e) {
                report($e);
            }
        }
    }

    private static function remind(): void
    {
        $due = DB::table('calendar_events')->where('kind', 'REMINDER')->whereNull('reminded_at')->where('starts_at', '<=', now())->where('starts_at', '>', now()->subDay())->lockForUpdate()->get(['id', 'created_by', 'title']);
        DB::table('calendar_events')->where('kind', 'REMINDER')->whereIn('id', $due->pluck('id'))->update(['reminded_at' => now()]);
        foreach ($due as $r) {
            event(new ReminderCame($r->id, $r->created_by, $r->title));
        }
    }
}
