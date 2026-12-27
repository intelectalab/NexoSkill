<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use App\Modules\Ai\Domain\Events\CreditsOrdered;
use App\Modules\Platform\Infrastructure\TeamStore;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

/** Una institución pidió créditos: quien registra los pagos recibe un correo. */
final class ReceiveCreditOrder
{
    public function handle(CreditsOrdered $event): void
    {
        $order = DB::connection('pgsql_platform')->table('ai_credit_purchases as p')->join('tenants as t', 't.id', '=', 'p.tenant_id')->where('p.id', $event->purchaseId)->where('p.status', 'PENDING')->first(['t.name', 'p.credits', 'p.amount']);
        if ($order === null) {
            return;
        }
        foreach (TeamStore::who('billing')->pluck('a.email') as $email) {
            Mail::to($email)->queue(new TeamLetter('Pidieron créditos de IA', "{$order->name} pidió ".number_format($order->credits).' créditos por S/ '.number_format((float) $order->amount, 2).'. Entran cuando confirmes su pago.', '/creditos-ia', 'Ver el pedido'));
        }
    }
}
