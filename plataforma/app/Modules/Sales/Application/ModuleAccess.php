<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\PaidModules;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Qué módulos abren los pagos de cada persona, los suyos y los de su empresa. Sale de lo que compró, no de la oferta
 * de hoy: cambiar la oferta no le cambia nada.
 *
 * @phpstan-import-type Gate from PaidModules
 */
final readonly class ModuleAccess implements PaidModules
{
    public function __construct(private TenantContext $context, private ModuleOffers $offers, private Calendar $calendar, private Readiness $readiness) {}

    public function of(string $studentId): array
    {
        return $this->context->elevate(function () use ($studentId): array {
            $own = $this->own($studentId);
            $company = $this->company($studentId);
            if ($own === [] && $company === []) {
                return [];
            }
            $free = $this->covered($studentId);
            $gates = [];
            foreach ([...array_keys($own), ...array_keys($company)] as $course) {
                if (isset($free[$course])) {
                    continue;
                }
                $a = $own[$course] ?? null;
                $b = $company[$course] ?? null;
                $gates[$course] = $a === null || $b === null ? $a ?? $b : [
                    // Lo que abre uno u otro, abierto está
                    'open' => array_values(array_unique([...$a['open'], ...$b['open']])), 'waits' => $a['waits'] + $b['waits'], 'rest' => $a['rest'] || $b['rest'], 'in_order' => $a['in_order'] && $b['in_order'],
                ];
            }

            // Un módulo de muestra se abre sin pago, a quien entró antes y a quien entre después
            $samples = $gates === [] ? [] : $this->offers->free(array_keys($gates));

            $gates = array_map(fn (array $g): array => [...$g, 'open' => array_values(array_unique([...$g['open'], ...$samples])), 'waits' => array_diff_key($g['waits'], array_flip($samples))], array_filter($gates));

            return $this->payable($studentId, $gates);
        });
    }

    public function upToDate(string $courseId): array
    {
        return $this->context->elevate(function () use ($courseId): array {
            $today = $this->calendar->today();
            $own = $this->plans($courseId)->groupBy('o.student_id')->selectRaw("o.student_id, bool_or(o.status = 'PENDING' and o.due_on < ?) as late", [$today])->pluck('late', 'student_id')->all();
            $company = DB::table('sales_company_seats as s')->join('sales_company_deals as d', 'd.id', '=', 's.deal_id')->leftJoin('sales_company_charges as c', fn ($j) => $j->on('c.deal_id', '=', 'd.id')->where('c.status', 'PENDING')->where('c.due_on', '<', $today))
                ->where('s.course_id', $courseId)->where('d.by_modules', true)->where('d.status', '<>', 'ANNULLED')->whereNull('s.left_on')->groupBy('s.student_id')->selectRaw('s.student_id, bool_or(c.id is not null) as late')->pluck('late', 'student_id')->all();

            return array_map(fn (mixed $late): bool => ! $late, $own + $company);
        });
    }

    public function unopened(string $courseId, array $sections): array
    {
        return $this->context->elevate(fn (): array => $this->offers->unopened($courseId, array_column(array_filter($sections, fn (array $s): bool => $s['content']), 'id'), $sections));
    }

    public function owing(string $courseId): array
    {
        return $this->context->elevate(function () use ($courseId): array {
            $own = $this->plans($courseId)->where('o.paid_certificate', true)->whereIn('o.status', ['PENDING', 'REVIEW'])->distinct()->pluck('o.student_id')->all();
            $company = DB::table('sales_company_charge_people as p')->join('sales_company_charges as c', 'c.id', '=', 'p.charge_id')->join('sales_company_deals as d', 'd.id', '=', 'c.deal_id')
                ->join('sales_company_seats as s', fn ($j) => $j->on('s.deal_id', '=', 'd.id')->on('s.student_id', '=', 'p.student_id'))
                ->where('s.course_id', $courseId)->where('d.paid_certificate', true)->where('d.status', '<>', 'ANNULLED')->where('c.status', 'PENDING')->distinct()->pluck('p.student_id')->all();

            /** @var list<string> */
            return array_values(array_unique([...$own, ...$company]));
        });
    }

    /** Las cuotas de ese curso de quienes ya empezaron a pagarlo por módulos. */
    private function plans(string $courseId): Builder
    {
        return DB::table('sales_orders as o')->where('o.kind', '<>', 'NORMAL')->whereExists(fn (Builder $q) => $q->from('sales_order_items as i')->whereColumn('i.order_id', 'o.id')->where('i.course_id', $courseId))->whereExists(self::started(...));
    }

    private static function started(Builder $q): void
    {
        $q->from('sales_orders as f')->whereColumn('f.plan_id', 'o.plan_id')->where('f.kind', 'INITIAL')
            // A quien matricularon a mano se le cobra desde el primer día
            ->where(fn (Builder $w) => $w->where('f.status', 'PAID')->orWhere(fn (Builder $h) => $h->where('f.by_hand', true)->whereIn('f.status', ['PENDING', 'REVIEW'])));
    }

    /** @return array<string, Gate> lo que compró por su cuenta */
    private function own(string $studentId): array
    {
        $rows = DB::table('sales_orders as o')->join('sales_order_items as i', 'i.order_id', '=', 'o.id')->where('o.student_id', $studentId)->whereNotNull('i.course_id')
            // Pagó todo junto un curso que además se estudia en orden: solo cuenta el orden
            ->where(fn (Builder $q) => $q->where(fn (Builder $w) => $w->where('o.kind', '<>', 'NORMAL')->whereExists(self::started(...)))->orWhere(fn (Builder $w) => $w->where('o.kind', 'NORMAL')->where('o.in_order', true)->where('o.status', 'PAID'))
                // Lo pidió entero, falta confirmar su pago y lo matricularon a mano: el curso espera ese pago
                ->orWhere(fn (Builder $w) => $w->where('o.kind', 'NORMAL')->where('o.by_hand', true)->where('i.enrolled', true)->whereIn('o.status', ['PENDING', 'REVIEW'])))
            ->orderBy('o.part')->get(['o.id', 'i.course_id', 'o.status', 'o.due_on', 'o.in_order', 'o.opens_unpaid', 'o.may_advance', 'o.part', 'o.kind', 'o.total', 'o.due_by']);
        $modules = DB::table('sales_order_modules')->whereIn('order_id', $rows->pluck('id'))->get(['order_id as id', 'section_id'])->groupBy('id');

        // Con la compra viva, una cuota anulada es una que la institución ya no cobra: su módulo se abre
        return $this->gates(array_values($rows->all()), $modules->all(), fn (stdClass $o): bool => in_array($o->status, ['PAID', 'CANCELLED'], true), $studentId);
    }

    /** @return array<string, Gate> lo que le paga su empresa */
    private function company(string $studentId): array
    {
        $rows = DB::table('sales_company_seats as s')->join('sales_company_deals as d', 'd.id', '=', 's.deal_id')->join('sales_company_charges as c', 'c.deal_id', '=', 'd.id')
            ->leftJoin('sales_company_charge_people as p', fn ($j) => $j->on('p.charge_id', '=', 'c.id')->where('p.student_id', $studentId))
            ->where('s.student_id', $studentId)->where('d.by_modules', true)->where('d.status', '<>', 'ANNULLED')
            ->orderBy('c.part')->get(['c.id', 's.course_id', 'c.status', 'c.due_on', 'd.in_order', 'd.opens_unpaid', 'd.may_advance', 's.left_on', DB::raw('p.student_id is not null as is_in')]);
        $modules = DB::table('sales_company_charge_modules')->whereIn('charge_id', $rows->pluck('id'))->get(['charge_id as id', 'section_id'])->groupBy('id');

        // Quien dejó la empresa conserva lo que ya abrió; a quien se pone al día le falta que se pague su parte
        return $this->gates(array_values($rows->all()), $modules->all(), fn (stdClass $c): bool => $c->is_in && in_array($c->status, ['PAID', 'CANCELLED'], true), null);
    }

    /**
     * @param  list<stdClass>  $rows  los pagos, en su orden
     * @param  array<array-key, Collection<int, stdClass>>  $modules  lo que abre cada uno
     * @param  callable(stdClass): bool  $isPaid
     * @param  string|null  $studentId  de quién son; null: los paga su empresa, siempre por fecha
     * @return array<string, Gate>
     */
    private function gates(array $rows, array $modules, callable $isPaid, ?string $studentId): array
    {
        $today = $this->calendar->today();
        $opens = array_map(fn (Collection $own): array => array_map(strval(...), array_values($own->pluck('section_id')->all())), $modules);
        $byCourse = [];
        foreach ($rows as $row) {
            if ($studentId !== null && $row->due_by !== 'DATE') {
                $byCourse[(string) $row->course_id][] = $row;
            }
        }
        $ready = $reached = [];
        $gates = [];
        foreach ($rows as $row) {
            $gate = $gates[$row->course_id] ?? ['open' => [], 'waits' => [], 'rest' => true, 'in_order' => (bool) $row->in_order];
            $sections = $opens[$row->id] ?? [];
            $left = ($row->left_on ?? null) !== null;
            $by = $studentId === null || (int) $row->part === 1 ? 'DATE' : $row->due_by;
            // Terminar el módulo anterior también habilita la cuota, si así se vendió
            $ahead = ['ready' => false, 'after' => null];
            if ($by !== 'DATE' && (! $row->may_advance || ($row->opens_unpaid && $by === 'DONE'))) {
                $ready[$row->course_id] ??= $this->readiness->of((string) $studentId, (string) $row->course_id, $byCourse[(string) $row->course_id] ?? [], $opens);
                $ahead = $ready[$row->course_id][$row->id] ?? $ahead;
            }
            $isDue = $row->due_on !== null && $row->due_on <= $today;
            // Por avance, una cuota tiene fecha solo desde que tocó: eso ya no se deshace
            $isReady = $isDue || $ahead['ready'] || ($by === 'DONE' && $row->due_on !== null);
            $ahead['ready'] && $reached[] = (string) $row->id;
            // Pagó antes en un curso que lleva su propio ritmo: espera su momento. Lo que ya no se cobra no espera
            $holds = ! $row->may_advance && ! $isReady && ($row->due_on !== null || $by === 'DONE');
            $early = $row->status === 'PAID' && $holds && $isPaid($row);
            if (($isPaid($row) && ! $early) || (! $left && $row->opens_unpaid && ($isDue || ($by === 'DONE' && $isReady)))) {
                array_push($gate['open'], ...$sections);
            } else {
                $gate['rest'] = false;
                if (! $left) {
                    $on = $early || $studentId !== null ? $row->due_on : $this->wait($rows, $row);
                    $gate['waits'] += array_fill_keys($sections, [
                        'on' => $on === null ? null : (string) $on, 'company' => $studentId === null, 'part' => $studentId === null || $row->kind === 'NORMAL' ? null : (int) $row->part - 1, 'paid' => $early,
                        'amount' => $studentId === null ? null : (string) $row->total, 'order' => $studentId !== null && $row->status === 'PENDING' ? (string) $row->id : null, 'online' => false, 'review' => $studentId !== null && $row->status === 'REVIEW',
                        'needs' => ! $holds ? null : ['item' => $by === 'DATE' ? null : $ahead['after'], 'on' => $by === 'DONE' || $row->due_on === null ? null : (string) $row->due_on, 'any' => $by === 'FIRST'],
                    ]);
                }
            }
            $gates[$row->course_id] = $gate;
        }
        // Lo que se ve abierto queda anotado: no se cierra si después cambia el curso
        $reached === [] || $this->readiness->record($reached);

        return $gates;
    }

    /**
     * Si esa cuota se puede pagar ahora mismo en línea, y si ya hay un pago comprobándose. A un menor no se le muestran montos.
     *
     * @param  array<string, Gate>  $gates
     * @return array<string, Gate>
     */
    private function payable(string $studentId, array $gates): array
    {
        $orders = array_values(array_unique(array_filter(array_merge([], ...array_map(fn (array $g): array => array_column($g['waits'], 'order'), array_values($gates))))));
        $hides = app(ChildClassrooms::class)->isKeptFromPrices($studentId);
        $checking = $orders === [] ? [] : DB::table('online_payments')->whereIn('order_id', $orders)->where('status', 'SENT')->pluck('order_id')->flip()->all();
        $range = $orders === [] || $hides ? null : app(OnlinePayments::class)->range();

        return array_map(fn (array $g): array => [...$g, 'waits' => array_map(function (array $w) use ($hides, $checking, $range): array {
            $isSent = isset($checking[$w['order'] ?? '']);

            return [...$w, 'amount' => $hides ? null : $w['amount'], 'order' => $hides || $isSent ? null : $w['order'], 'review' => $w['review'] || $isSent, 'online' => ! $isSent && $w['order'] !== null && $w['amount'] !== null && OnlinePayments::covers($w['amount'], $range)];
        }, $g['waits'])], $gates);
    }

    /**
     * Cuándo se abre lo de la empresa: con el cobro que falta. Quien entró tarde y se pone al día espera el primero por pagar.
     *
     * @param  list<stdClass>  $rows
     */
    private function wait(array $rows, stdClass $row): string
    {
        if ($row->is_in || $row->status === 'PENDING') {
            return (string) $row->due_on;
        }
        foreach ($rows as $next) {
            if ($next->course_id === $row->course_id && $next->status === 'PENDING' && $next->is_in) {
                return (string) $next->due_on;
            }
        }

        return (string) $row->due_on;
    }

    /** @return array<string, true> los cursos que además tiene pagados enteros, de otra forma */
    private function covered(string $studentId): array
    {
        $orders = DB::table('sales_orders as o')->join('sales_order_items as i', 'i.order_id', '=', 'o.id')->where('o.student_id', $studentId)->where('o.kind', 'NORMAL')->where('o.in_order', false)->whereNull('o.subscription_id')->where('o.status', 'PAID')->whereNotNull('i.course_id')->pluck('i.course_id');
        $deals = DB::table('sales_company_seats as s')->join('sales_company_deals as d', 'd.id', '=', 's.deal_id')->where('s.student_id', $studentId)->where('d.by_modules', false)->where('d.status', '<>', 'ANNULLED')->pluck('s.course_id');
        $plans = DB::table('sales_subscription_courses as c')->join('sales_subscriptions as s', 's.id', '=', 'c.subscription_id')->where('s.status', 'ACTIVE')->where('s.student_id', $studentId)->whereNull('c.replaced_on')->pluck('c.course_id');

        return array_fill_keys([...$orders, ...$deals, ...$plans], true);
    }
}
