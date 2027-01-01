<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Courses\Application\Contracts\FinishedModules;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Modules\Sales\Domain\ModulePlan;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Cuándo toca pagar una cuota que no espera solo a su fecha: al terminar el módulo anterior. */
final readonly class Readiness
{
    /** Días para pagarla desde que terminó el módulo anterior, si el plan no lleva fechas. */
    public const int DAYS = 3;

    public function __construct(private TenantContext $context, private Calendar $calendar, private ModuleOffers $offers) {}

    /**
     * De las cuotas de una compra, cuáles ya tocan porque terminó el módulo anterior. Solo cuentan los módulos que compró.
     *
     * @param  list<stdClass>  $orders  id y part de cada una
     * @param  array<array-key, list<string>>  $opens  lo que abre cada orden
     * @return array<string, array{ready: bool, after: string|null}> after: el módulo que le falta terminar
     */
    public function of(string $studentId, string $courseId, array $orders, array $opens): array
    {
        // Se pide aquí y no al construirse: el curso también pregunta por los pagos
        $modules = array_column(app(FinishedModules::class)->finished($studentId, $courseId), null, 'id');
        $counted = array_values(array_diff(array_keys($modules), $this->offers->free([$courseId])));
        $parts = [];
        foreach ($orders as $order) {
            $parts[(int) $order->part - 1] = $opens[$order->id] ?? [];
        }
        $ready = [];
        foreach ($orders as $order) {
            $left = array_values(array_filter(array_map(fn (string $id): array => $modules[$id], ModulePlan::before($counted, $parts, (int) $order->part - 1)), fn (array $m): bool => ! $m['done']));
            $ready[(string) $order->id] = ['ready' => $modules !== [] && $left === [], 'after' => ModulePlan::listed(array_column($left, 'title'))];
        }

        return $ready;
    }

    /** Terminó algo: si con eso cerró un módulo, la cuota que esperaba ya tiene hasta cuándo pagarse. */
    public function worked(WorkFinished|GradeChanged|AnswersGraded $event): void
    {
        $this->context->elevate(fn () => $this->settle($event->studentId, $event->courseId));
    }

    /** Lo que se terminó sin avisar: porque ya lo tenía hecho al comprar, o porque cambió el curso. */
    public function settleAll(): void
    {
        foreach (DB::table('sales_orders as o')->join('sales_order_items as i', 'i.order_id', '=', 'o.id')->where('o.due_by', 'DONE')->where('o.status', 'PENDING')->whereNull('o.due_on')->distinct()->get(['o.student_id', 'i.course_id']) as $one) {
            $one->course_id === null || $this->settle((string) $one->student_id, (string) $one->course_id);
        }
    }

    private function settle(string $studentId, string $courseId): void
    {
        $plans = DB::table('sales_orders as o')->join('sales_order_items as i', 'i.order_id', '=', 'o.id')->where('o.student_id', $studentId)->where('i.course_id', $courseId)
            ->where('o.kind', 'MODULE')->where(fn (Builder $q) => $this->missing($q, 'o.'))->distinct()->pluck('o.plan_id');
        foreach ($plans as $plan) {
            $orders = array_values(DB::table('sales_orders')->where('plan_id', $plan)->orderBy('part')->get(['id', 'part'])->all());
            $opens = DB::table('sales_order_modules')->whereIn('order_id', array_column($orders, 'id'))->get(['order_id', 'section_id'])->groupBy('order_id')
                ->map(fn ($rows): array => array_map(strval(...), array_values($rows->pluck('section_id')->all())))->all();
            $this->record(array_keys(array_filter($this->of($studentId, $courseId, $orders, $opens), fn (array $r): bool => $r['ready'])));
        }
    }

    /**
     * Ya tocan, y así se quedan aunque después cambie el curso. Por pagar sin fecha: desde hoy tiene unos días. Pagada que
     * esperaba su momento: el momento fue hoy. Dos avisos a la vez no mueven nada dos veces.
     *
     * @param  list<string>  $orderIds
     */
    public function record(array $orderIds): void
    {
        $due = fn (): Builder => DB::table('sales_orders')->whereIn('id', $orderIds)->where('kind', 'MODULE')->where(fn (Builder $q) => $this->missing($q));
        $due()->where('status', 'PAID')->update(['due_on' => $this->calendar->today()]);
        $due()->where('status', '<>', 'PAID')->update(['due_on' => $this->calendar->today(self::DAYS)]);
    }

    /** Las cuotas por avance de las que todavía no consta que tocaron. */
    private function missing(Builder $q, string $at = ''): void
    {
        $q->where(fn (Builder $w) => $w->where("{$at}due_by", 'DONE')->whereIn("{$at}status", ['PENDING', 'REVIEW'])->whereNull("{$at}due_on"))
            ->orWhere(fn (Builder $w) => $w->where("{$at}due_by", '<>', 'DATE')->where("{$at}status", 'PAID')->where("{$at}may_advance", false)
                ->where(fn (Builder $d) => $d->whereNull("{$at}due_on")->orWhere("{$at}due_on", '>', $this->calendar->today())));
    }
}
