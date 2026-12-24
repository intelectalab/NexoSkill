<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Sales\Domain\Events\InstallmentDue;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Cada día: pide el pago del mes que viene, recuerda el que venció y termina los planes que no siguen. Correr dos veces no repite nada. */
final class RenewPlans implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    /** Días antes de la fecha de pago en que aparece la orden del mes siguiente. */
    private const int AHEAD = 5;

    public int $timeout = 300;

    public int $tries = 1;

    public int $uniqueFor = 600;

    public function handle(TenantContext $context, Calendar $calendar, Subscriptions $subscriptions, Orders $orders, Features $features): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(fn () => $this->renew($calendar, $subscriptions, $orders, $features)));
            } catch (Throwable $e) {
                // Una institución que falla no detiene a las demás
                report($e);
            }
        }
    }

    private function renew(Calendar $calendar, Subscriptions $subscriptions, Orders $orders, Features $features): void
    {
        $today = $calendar->today();
        $mayEnd = $features->mayPause();
        foreach (DB::table('sales_subscriptions')->where('status', 'ACTIVE')->where('renews_on', '<=', $calendar->today(self::AHEAD))->pluck('id') as $id) {
            DB::transaction(function () use ($id, $today, $calendar, $subscriptions, $orders, $mayEnd): void {
                $s = $subscriptions->locked((string) $id);
                if ($s->status !== 'ACTIVE' || $s->renews_on > $calendar->today(self::AHEAD) || $subscriptions->isSettling((string) $id)) {
                    return;
                }
                if ($s->cancelling) {
                    $s->renews_on <= $today && $subscriptions->end($s, unpaid: false);

                    return;
                }
                if ($mayEnd && $s->renews_on < $calendar->today(-Subscriptions::GRACE)) {
                    $subscriptions->closeOpenOrder($s);
                    $subscriptions->end($s, unpaid: true);

                    return;
                }
                $order = $orders->bill($s, (string) $s->renews_on, null);
                DB::afterCommit(fn () => event(new InstallmentDue($order, (string) $s->student_id, (string) $s->title, 1, 1, (string) $s->renews_on, $s->renews_on < $today)));
            });
        }
    }
}
