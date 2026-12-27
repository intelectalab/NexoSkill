<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Sales\Application\Contracts\PaymentDates;
use App\Modules\Sales\Domain\ModulePlan;
use App\Modules\Tenancy\Application\Contracts\Features;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class DuePayments implements PaymentDates
{
    public function __construct(private CurrentPerson $person, private MonthlyFees $monthly, private Features $features) {}

    public function due(string $from, string $until, ?string $child = null): array
    {
        if ($child !== null) {
            return $this->features->monthlyPayer() === 'FAMILY' ? self::at($this->monthly->dates([$child], $from, $until), '/pagos') : [];
        }
        $orders = DB::table('sales_orders')->where('status', 'PENDING')->where('due_on', '>=', $from)->where('due_on', '<', $until);
        if ($this->person->role() === 'STUDENT') {
            $mine = $orders->where('student_id', $this->person->id())->orderBy('due_on')->get(['id', 'kind', 'part', 'parts', 'due_on', 'bundle_title']);
            $titles = DB::table('sales_order_items')->whereIn('order_id', $mine->pluck('id'))->pluck('title', 'order_id');

            // Donde paga la familia, el alumno no ve cobros
            $monthly = $this->features->monthlyPayer() === 'STUDENT' ? $this->monthly->dates([$this->person->id()], $from, $until) : [];

            return [...self::at($monthly, '/pagos'), ...array_values($mine->map(function (stdClass $o) use ($titles): array {
                $what = $o->bundle_title ?? $titles[$o->id] ?? '';

                return ['id' => $o->id, 'day' => $o->due_on, 'title' => $o->parts > 1 ? 'Vence '.ModulePlan::name($o->kind, $o->part, $o->parts)." de «{$what}»" : "Vence el pago de «{$what}»", 'path' => '/catalogo/compras'];
            })->all())];
        }
        if (! $this->person->isAdministrator() || ! $this->person->may('sales.manage')) {
            return [];
        }

        return [...self::at($this->monthly->dates(null, $from, $until), '/ventas/mensualidades'), ...array_values($orders->groupBy('due_on')->orderBy('due_on')->selectRaw('due_on, count(*)::int as total')->get()
            ->map(fn (stdClass $d): array => ['id' => $d->due_on, 'day' => $d->due_on, 'title' => $d->total === 1 ? 'Vence 1 pago' : "Vencen {$d->total} pagos", 'path' => '/ventas'])->all())];
    }

    /**
     * @param  list<array{id: string, day: string, title: string}>  $dates
     * @return list<array{id: string, day: string, title: string, path: string}>
     */
    private static function at(array $dates, string $path): array
    {
        return array_map(fn (array $d): array => [...$d, 'path' => $path], $dates);
    }
}
