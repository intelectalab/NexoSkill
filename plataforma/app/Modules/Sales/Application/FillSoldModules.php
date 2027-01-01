<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Domain\Events\CoursePublished;
use App\Modules\Sales\Domain\ModulePlan;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Cuotas que se vendieron sin anotar qué abrían, porque su módulo todavía estaba vacío: al publicar toman el que la
 * oferta de hoy pone en esa misma cuota. Lo que una compra ya tiene asignado no se toca.
 */
final readonly class FillSoldModules
{
    public function __construct(private TenantContext $context, private ModuleOffers $offers) {}

    public function handle(CoursePublished $event): void
    {
        $this->context->elevate(function () use ($event): void {
            $orders = DB::table('sales_orders as o')->where('o.kind', 'MODULE')->whereIn('o.status', ['PENDING', 'REVIEW', 'PAID'])
                ->whereExists(fn (Builder $q) => $q->from('sales_order_items as i')->whereColumn('i.order_id', 'o.id')->where('i.course_id', $event->courseId))
                ->whereNotExists(fn (Builder $q) => $q->from('sales_order_modules as m')->whereColumn('m.order_id', 'o.id'))->get(['o.id', 'o.plan_id', 'o.part', 'o.created_at']);
            $charges = DB::table('sales_company_charges as c')->join('sales_company_deals as d', 'd.id', '=', 'c.deal_id')->where('d.by_modules', true)->where('d.status', '<>', 'ANNULLED')->whereIn('c.status', ['PENDING', 'PAID'])->where('c.part', '>', 1)
                ->whereExists(fn (Builder $q) => $q->from('sales_company_items as i')->whereColumn('i.deal_id', 'd.id')->where('i.course_id', $event->courseId))
                ->whereNotExists(fn (Builder $q) => $q->from('sales_company_charge_modules as m')->whereColumn('m.charge_id', 'c.id'))->get(['c.id', 'c.deal_id', 'c.part', 'c.parts', 'd.created_at']);
            $plan = $orders->isEmpty() && $charges->isEmpty() ? null : $this->offers->plan($event->courseId);
            if ($plan === null) {
                return;
            }
            // Uno sin costo ya está abierto para todos
            $free = array_flip($this->offers->free([$event->courseId]));
            foreach ($orders->groupBy('plan_id') as $planId => $own) {
                $taken = DB::table('sales_order_modules as m')->join('sales_orders as o', 'o.id', '=', 'm.order_id')->where('o.plan_id', $planId)->pluck('m.section_id')->flip()->all();
                foreach ($own as $order) {
                    $this->put('sales_order_modules', 'order_id', $order, array_diff_key($plan->opens[(int) $order->part - 1] ?? [], $taken, $free));
                }
            }
            foreach ($charges->groupBy('deal_id') as $deal => $own) {
                $taken = DB::table('sales_company_charge_modules as m')->join('sales_company_charges as c', 'c.id', '=', 'm.charge_id')->where('c.deal_id', $deal)->pluck('m.section_id')->flip()->all();
                foreach ($own as $charge) {
                    $part = self::partOf($plan, $charge);
                    $part === null || $this->put('sales_company_charge_modules', 'charge_id', $charge, array_diff_key($plan->opens[$part] ?? [], $taken, $free));
                }
            }
        });
    }

    /** Qué cuota es ese cobro. Si la primera venció el mismo día que el pago inicial, fueron un solo cobro. */
    private static function partOf(ModulePlan $plan, stdClass $charge): ?int
    {
        $together = count($plan->amounts) - (int) $charge->parts;

        // Con otro número de cuotas que al venderse, ya no se sabe cuál es
        return $together < 0 || $together > ($plan->firstPart === 'NEXT_MONTH' ? 0 : 1) ? null : (int) $charge->part - 1 + $together;
    }

    /** Cuándo se creó un módulo, en milisegundos: su identificador lo lleva delante. Si no lo lleva, es de antes. */
    private static function madeAt(string $id): int
    {
        return $id[14] === '7' ? (int) hexdec(substr(str_replace('-', '', $id), 0, 12)) : 0;
    }

    /** @param array<string, string> $modules su nombre, por identificador */
    private function put(string $table, string $key, stdClass $row, array $modules): void
    {
        // Uno que se agregó después de la venta no es el que se le mostró, salvo que ya no quede otro
        $sold = (int) Carbon::parse($row->created_at)->getTimestampMs();
        $shown = array_filter($modules, fn (string $id): bool => self::madeAt($id) <= $sold, ARRAY_FILTER_USE_KEY);
        $modules = $shown === [] ? $modules : $shown;
        DB::table($table)->insertOrIgnore(array_map(fn (string $id, string $title): array => ['tenant_id' => $this->context->tenantId(), $key => $row->id, 'section_id' => $id, 'title' => $title], array_keys($modules), array_values($modules)));
    }
}
