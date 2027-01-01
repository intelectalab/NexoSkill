<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\ModulePlan;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use App\Shared\Files\ListSheet;
use Generator;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use stdClass;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Las cuotas por cobrar: las de cada persona y las de cada empresa, juntas y por su fecha. */
final readonly class Receivables
{
    private const array TABS = ['LATE' => 'Vencidas', 'WEEK' => 'Vencen esta semana', 'DUE' => 'Por vencer', 'PAID' => 'Pagadas'];

    public function __construct(private Calendar $calendar, private StudentDirectory $people, private Orders $orders, private CompanyCharges $charges, private Features $features) {}

    /** @return array{data: list<array<string, mixed>>, numbers: array{late: string, due: string, owing: int}, sum: array{total: string, count: int}, rule: string, meta: array{total: int, page: int, pages: int}} */
    public function page(Request $request): array
    {
        $f = self::read($request);
        $today = $this->calendar->today();
        $page = $this->sorted($f)->paginate(25);
        // Lo que se debe sigue el filtro, y es lo mismo en cualquier pestaña
        $sum = $this->filtered($f)->where('status', 'PENDING')
            ->selectRaw('coalesce(sum(total) filter (where due_on < ?), 0)::numeric(12,2)::text as late, coalesce(sum(total) filter (where due_on >= ? or due_on is null), 0)::numeric(12,2)::text as due, count(distinct coalesce(student_id, company_id)) filter (where due_on < ?) as owing', [$today, $today, $today])->sole();

        return [
            'data' => $this->shown(array_values($page->items())),
            'numbers' => ['late' => (string) $sum->late, 'due' => (string) $sum->due, 'owing' => (int) $sum->owing],
            'sum' => $this->sum($f),
            // Qué pasa aquí con quien no paga
            'rule' => $this->features->mayPause() ? (string) (DB::table('sales_settings')->value('overdue') ?? 'NO_CUT') : 'NO_CUT',
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ];
    }

    /** Lo filtrado, entero, con sus filtros y su total escritos arriba. */
    public function sheet(Request $request): BinaryFileResponse
    {
        $f = self::read($request);
        $sum = $this->sum($f);
        $told = array_filter(['Estado' => self::TABS[$f['show']], 'Búsqueda' => $f['q'], 'Quién debe' => ['PERSON' => 'Personas', 'COMPANY' => 'Empresas'][$f['who']] ?? '', 'Curso' => $f['course'] === '' ? '' : (string) DB::table('courses')->where('id', $f['course'])->value('title'),
            'Vence desde' => $f['from'], 'Vence hasta' => $f['to'], 'Importe desde' => $f['min'], 'Importe hasta' => $f['max']], fn (string $said): bool => $said !== '');
        $about = array_map(fn (string $name, string $said): array => [$name, $said], array_keys($told), array_values($told));

        return ListSheet::download('cuotas.xlsx', 'Cuotas por cobrar', [...$about, ['Cuotas', $sum['count']], ['Total en '.LocalMoney::currency()->value, (float) $sum['total']]],
            ['Quién debe', 'Empresa', 'Curso', 'Cuota', 'Importe', 'Vence', 'Estado', 'Días de atraso', 'Pagada'], $this->lines($f));
    }

    /**
     * @param  array<string, string>  $f
     * @return Generator<int, list<string|int|float|null>>
     */
    private function lines(array $f): Generator
    {
        $zone = $this->calendar->zone();
        // El orden se resuelve una sola vez: después cada lote se lee por su id, y ninguna cuota se salta ni se repite
        foreach (array_chunk($this->sorted($f)->pluck('id')->all(), 500) as $ids) {
            $found = DB::query()->fromSub(self::dues(), 'x')->whereIn('id', $ids)->get()->keyBy('id');
            $rows = array_values(array_filter(array_map(fn (string $id): ?stdClass => $found->get($id), $ids)));
            foreach ($this->shown($rows) as $d) {
                /** @var array{who: string, company: bool, title: string, kind: string, part: int, parts: int, total: string, due_on: string|null, status: string, late_days: int, paid_at: string|null} $d */
                yield [$d['who'], $d['company'] ? 'Sí' : 'No', $d['title'], ucfirst((string) preg_replace('/^(el|la) /', '', ModulePlan::name($d['kind'], $d['part'], $d['parts']))), (float) $d['total'], $d['due_on'],
                    $d['late_days'] > 0 ? 'Vencida' : ['PENDING' => 'Por vencer', 'REVIEW' => 'Por confirmar', 'PAID' => 'Pagada'][$d['status']] ?? '', $d['late_days'] ?: null, $d['paid_at'] === null ? null : Carbon::parse($d['paid_at'])->setTimezone($zone)->format('Y-m-d H:i')];
            }
        }
    }

    /** @return array<string, string> cada filtro como se pidió; vacío, sin filtrar */
    private static function read(Request $request): array
    {
        $day = ['nullable', 'date_format:Y-m-d'];
        $amount = ['nullable', 'numeric', 'decimal:0,2', 'between:0,9999999999'];
        $request->validate(['show' => ['nullable', Rule::in(array_keys(self::TABS))], 'q' => ['nullable', 'string', 'max:100'], 'page' => ['nullable', 'integer', 'between:1,100000'], 'who' => ['nullable', 'in:PERSON,COMPANY'], 'course' => ['nullable', 'uuid'],
            'from' => $day, 'to' => $day, 'min' => $amount, 'max' => $amount, 'sort' => ['nullable', 'in:who,title,part,total,due_on'], 'down' => ['nullable', 'boolean']]);
        $f = [];
        foreach (['show', 'q', 'who', 'course', 'from', 'to', 'min', 'max', 'sort'] as $name) {
            $f[$name] = $request->string($name)->squish()->value();
        }

        return [...$f, 'show' => $f['show'] ?: 'LATE', 'down' => $request->boolean('down') ? '1' : ''];
    }

    /**
     * Todas las que cumplen el filtro, sea cual sea la pestaña.
     *
     * @param  array<string, string>  $f
     */
    private function filtered(array $f): Builder
    {
        $like = '%'.addcslashes($f['q'], '%_\\').'%';

        return DB::query()->fromSub(self::dues(), 'x')
            ->when($f['q'] !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $this->people->named($w, 'x.student_id', $f['q'])->orWhereLike('company', $like)->orWhereLike('title', $like)))
            ->when($f['who'] !== '', fn (Builder $q) => $q->whereNull($f['who'] === 'PERSON' ? 'company_id' : 'student_id'))
            ->when($f['course'] !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereExists(fn (Builder $i) => $i->from('sales_order_items as i')->whereColumn('i.order_id', 'x.id')->where('i.course_id', $f['course']))
                ->orWhereExists(fn (Builder $i) => $i->from('sales_company_charges as k')->join('sales_company_items as i', 'i.deal_id', '=', 'k.deal_id')->whereColumn('k.id', 'x.id')->where('i.course_id', $f['course']))))
            ->when($f['from'] !== '', fn (Builder $q) => $q->where('due_on', '>=', $f['from']))->when($f['to'] !== '', fn (Builder $q) => $q->where('due_on', '<=', $f['to']))
            ->when($f['min'] !== '', fn (Builder $q) => $q->whereRaw('total >= ?::numeric', [$f['min']]))->when($f['max'] !== '', fn (Builder $q) => $q->whereRaw('total <= ?::numeric', [$f['max']]));
    }

    /** @param array<string, string> $f */
    private function tab(array $f): Builder
    {
        $today = $this->calendar->today();
        $rows = $this->filtered($f);

        return match ($f['show']) {
            'PAID' => $rows->where('status', 'PAID'),
            'WEEK' => $rows->where('status', 'PENDING')->whereBetween('due_on', [$today, $this->calendar->today(7)]),
            'DUE' => $rows->whereIn('status', ['PENDING', 'REVIEW'])->where(fn (Builder $q) => $q->where('due_on', '>=', $today)->orWhereNull('due_on')->orWhere('status', 'REVIEW')),
            default => $rows->where('status', 'PENDING')->where('due_on', '<', $today),
        };
    }

    /** @param array<string, string> $f */
    private function sorted(array $f): Builder
    {
        $down = $f['down'] !== '' ? ' desc' : ' asc';
        $rows = $this->tab($f);

        return (match ($f['sort']) {
            'who' => $rows->orderByRaw('coalesce(lower(company), '.$this->people->nameSql('x.student_id').')'.$down),
            'title' => $rows->orderByRaw('lower(title)'.$down),
            'part', 'total', 'due_on' => $rows->orderByRaw($f['sort'].$down.' nulls last'),
            default => $f['show'] === 'PAID' ? $rows->orderByDesc('paid_at') : $rows->orderBy('due_on'),
        })->orderBy('id');
    }

    /**
     * @param  array<string, string>  $f
     * @return array{total: string, count: int}
     */
    private function sum(array $f): array
    {
        $sum = $this->tab($f)->selectRaw('coalesce(sum(total), 0)::numeric(14,2)::text as total, count(*) as count')->sole();

        return ['total' => (string) $sum->total, 'count' => (int) $sum->count];
    }

    /**
     * @param  list<stdClass>  $rows
     * @return list<array<string, mixed>>
     */
    private function shown(array $rows): array
    {
        $today = $this->calendar->today();
        $names = $this->people->describe(array_values(array_unique(array_filter(array_column($rows, 'student_id')))));

        return array_map(fn (stdClass $r): array => [
            'id' => $r->id, 'company' => $r->company_id !== null, 'company_id' => $r->company_id, 'student_id' => $r->student_id, 'who' => $r->company ?? trim(($names[$r->student_id]['first_name'] ?? '').' '.($names[$r->student_id]['last_name'] ?? '')),
            'title' => $r->title, 'kind' => $r->kind, 'part' => $r->part, 'parts' => $r->parts, 'total' => $r->total, 'due_on' => $r->due_on, 'status' => $r->status, 'late_days' => $r->status === 'PENDING' && $r->due_on !== null && $r->due_on < $today ? (int) date_diff(date_create($r->due_on) ?: now(), date_create($today) ?: now())->days : 0,
            'paid_at' => $r->paid_at, 'reminded' => $r->reminded_on === $today, 'can_drop' => $r->kind !== 'INITIAL' && ($r->kind !== 'NORMAL' || $r->part > 1) && ! ($r->status === 'PAID' && $r->method === 'ONLINE'),
        ], $rows);
    }

    public function remind(string $id): void
    {
        $this->isCharge($id) ? $this->charges->remind($id) : $this->orders->remind($id);
    }

    public function move(string $id, string $dueOn, string $reason): void
    {
        $this->isCharge($id) ? $this->charges->move($id, $dueOn, $reason) : $this->orders->move($id, $dueOn, $reason);
    }

    public function drop(string $id, string $reason): void
    {
        $this->isCharge($id) ? $this->charges->drop($id, $reason) : $this->orders->dropPart($id, $reason);
    }

    public function pay(string $id, string $method, ?string $reference): void
    {
        $this->isCharge($id) ? $this->charges->pay($id, $method, $reference) : $this->orders->confirm($id, $method, $reference);
    }

    private function isCharge(string $id): bool
    {
        return DB::table('sales_company_charges')->where('id', $id)->exists();
    }

    /** Una compra en cuotas que nunca empezó a pagarse no es deuda; la de quien matricularon a mano y un cobro de una empresa, sí. */
    private static function dues(): Builder
    {
        return DB::table('sales_orders as o')->where('o.parts', '>', 1)->whereIn('o.status', ['PENDING', 'REVIEW', 'PAID'])
            ->where(fn (Builder $w) => $w->where('o.by_hand', true)->orWhereExists(fn (Builder $q) => $q->from('sales_orders as p')->whereColumn('p.plan_id', 'o.plan_id')->where('p.status', 'PAID')))
            ->selectRaw("o.id, o.student_id, null::uuid as company_id, null::text as company, coalesce(o.bundle_title, (select string_agg(i.title, ', ' order by i.title) from sales_order_items i where i.order_id = o.id)) as title, o.kind, o.part, o.parts, o.total::numeric as total, o.due_on, o.status, o.paid_at, o.reminded_on, o.method")
            ->unionAll(DB::table('sales_company_dues as d')->join('sales_companies as c', 'c.id', '=', 'd.company_id')->whereNotNull('d.charge_id')->where('d.total', '>', 0)->whereIn('d.status', ['PENDING', 'PAID'])
                ->selectRaw("d.charge_id, null::uuid, d.company_id, c.name, d.title, 'COMPANY', d.part, d.parts, d.total::numeric, d.due_on, d.status, d.paid_at, d.reminded_on, d.method"));
    }
}
