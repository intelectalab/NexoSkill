<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Sales\Domain\Events\InstallmentDue;
use App\Modules\Sales\Domain\ModulePlan;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Avisa las cuotas que vencen en tres días y las que ya vencieron. Correr dos veces no avisa dos veces. */
final class RemindInstallments implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 300;

    public int $tries = 1;

    public int $uniqueFor = 600;

    public function handle(TenantContext $context, Calendar $calendar, CompanyCharges $charges, Readiness $readiness): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(function () use ($calendar, $charges, $readiness): void {
                    $readiness->settleAll();
                    $this->remind($calendar);
                    $charges->remindAll();
                }));
            } catch (Throwable $e) {
                // Una institución que falla no detiene a las demás
                report($e);
            }
        }
    }

    private function remind(Calendar $calendar): void
    {
        $today = $calendar->today();
        $due = DB::table('sales_orders as o')->where('o.status', 'PENDING')->where('o.due_on', '<=', $calendar->today(3))
            // La primera cuota se paga al comprar: mientras nadie pagó nada, no hay deuda. A quien matricularon a mano ya se le cobra
            ->where(fn ($w) => $w->where('o.by_hand', true)->orWhereExists(fn ($q) => $q->from('sales_orders as p')->whereColumn('p.plan_id', 'o.plan_id')->where('p.status', 'PAID')))
            // Quien entra otro día no recibe avisos antes de entrar
            ->whereNotExists(fn ($q) => $q->from('sales_orders as f')->whereColumn('f.plan_id', 'o.plan_id')->where('f.by_hand', true)->where('f.kind', 'INITIAL')->where('f.status', 'PENDING')->where('f.due_on', '>', $today))
            ->get(['o.id', 'o.student_id', 'o.kind', 'o.part', 'o.parts', 'o.due_on', 'o.total', 'o.bundle_title']);
        $titles = DB::table('sales_order_items')->whereIn('order_id', $due->pluck('id'))->pluck('title', 'order_id');
        $opens = DB::table('sales_order_modules')->whereIn('order_id', $due->pluck('id'))->orderBy('title')->get(['order_id', 'title'])->groupBy('order_id');
        foreach ($due as $o) {
            if ($o->kind !== 'NORMAL') {
                // Tres días antes, el día y tres días después. En medio, silencio
                if ($o->due_on >= $today || $o->due_on <= $calendar->today(-3)) {
                    event(new InstallmentDue((string) $o->id, (string) $o->student_id, (string) ($titles[$o->id] ?? ''), (int) $o->part, (int) $o->parts, (string) $o->due_on, $o->due_on < $today, ModulePlan::name($o->kind, $o->part, $o->parts), (string) $o->total,
                        array_values(($opens->get($o->id) ?? collect())->pluck('title')->all()), $o->due_on === $today));
                }

                continue;
            }
            event(new InstallmentDue((string) $o->id, (string) $o->student_id, (string) ($o->bundle_title ?? $titles[$o->id] ?? ''), (int) $o->part, (int) $o->parts, (string) $o->due_on, $o->due_on < $today));
        }
    }
}
