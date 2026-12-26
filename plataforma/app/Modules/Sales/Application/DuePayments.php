<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Sales\Application\Contracts\PaymentDates;
use App\Modules\Sales\Domain\ModulePlan;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class DuePayments implements PaymentDates
{
    public function __construct(private CurrentPerson $person) {}

    public function due(string $from, string $until): array
    {
        $orders = DB::table('sales_orders')->where('status', 'PENDING')->where('due_on', '>=', $from)->where('due_on', '<', $until);
        if ($this->person->role() === 'STUDENT') {
            $mine = $orders->where('student_id', $this->person->id())->orderBy('due_on')->get(['id', 'kind', 'part', 'parts', 'due_on', 'bundle_title']);
            $titles = DB::table('sales_order_items')->whereIn('order_id', $mine->pluck('id'))->pluck('title', 'order_id');

            return array_values($mine->map(function (stdClass $o) use ($titles): array {
                $what = $o->bundle_title ?? $titles[$o->id] ?? '';

                return ['id' => $o->id, 'day' => $o->due_on, 'title' => $o->parts > 1 ? 'Vence '.ModulePlan::name($o->kind, $o->part, $o->parts)." de «{$what}»" : "Vence el pago de «{$what}»"];
            })->all());
        }
        if (! $this->person->isAdministrator() || ! $this->person->may('sales.manage')) {
            return [];
        }

        return array_values($orders->groupBy('due_on')->orderBy('due_on')->selectRaw('due_on, count(*)::int as total')->get()
            ->map(fn (stdClass $d): array => ['id' => $d->due_on, 'day' => $d->due_on, 'title' => $d->total === 1 ? 'Vence 1 pago' : "Vencen {$d->total} pagos"])->all());
    }
}
