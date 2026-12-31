<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Tenancy\Application\Contracts\Features;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Las cuotas por cobrar: las de cada persona y las de cada empresa, juntas y por su fecha. */
final readonly class Receivables
{
    public function __construct(private Calendar $calendar, private StudentDirectory $people, private Orders $orders, private CompanyCharges $charges, private Features $features) {}

    /**
     * @param  'LATE'|'WEEK'|'DUE'|'PAID'  $show
     * @return array{data: list<array<string, mixed>>, numbers: array{late: string, due: string, owing: int}, rule: string, meta: array{total: int, page: int, pages: int}}
     */
    public function page(string $show, string $search): array
    {
        $today = $this->calendar->today();
        $found = $search === '' ? null : array_column($this->people->search($search, limit: 200), 'id');
        $like = '%'.addcslashes($search, '%_\\').'%';
        $rows = DB::query()->fromSub(self::dues(), 'x')
            ->when($found !== null, fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereIn('student_id', $found ?? [])->orWhereLike('company', $like)->orWhereLike('title', $like)));
        $page = match ($show) {
            'PAID' => $rows->clone()->where('status', 'PAID')->orderByDesc('paid_at'),
            'LATE' => $rows->clone()->where('status', 'PENDING')->where('due_on', '<', $today)->orderBy('due_on'),
            'WEEK' => $rows->clone()->where('status', 'PENDING')->whereBetween('due_on', [$today, $this->calendar->today(7)])->orderBy('due_on'),
            'DUE' => $rows->clone()->whereIn('status', ['PENDING', 'REVIEW'])->where(fn (Builder $q) => $q->where('due_on', '>=', $today)->orWhere('status', 'REVIEW'))->orderBy('due_on'),
        };
        $page = $page->orderBy('id')->paginate(25);
        $sum = DB::query()->fromSub(self::dues(), 'x')->where('status', 'PENDING')
            ->selectRaw('coalesce(sum(total) filter (where due_on < ?), 0)::numeric(12,2)::text as late, coalesce(sum(total) filter (where due_on >= ?), 0)::numeric(12,2)::text as due, count(distinct coalesce(student_id, company_id)) filter (where due_on < ?) as owing', [$today, $today, $today])->sole();
        /** @var list<stdClass> $items */
        $items = $page->items();
        $names = $this->people->describe(array_values(array_unique(array_filter(array_column($items, 'student_id')))));

        return [
            'data' => array_map(fn (stdClass $r): array => [
                'id' => $r->id, 'company' => $r->company_id !== null, 'company_id' => $r->company_id, 'student_id' => $r->student_id, 'who' => $r->company ?? trim(($names[$r->student_id]['first_name'] ?? '').' '.($names[$r->student_id]['last_name'] ?? '')),
                'title' => $r->title, 'kind' => $r->kind, 'part' => $r->part, 'parts' => $r->parts, 'total' => $r->total, 'due_on' => $r->due_on, 'status' => $r->status, 'late_days' => $r->status === 'PENDING' && $r->due_on < $today ? (int) date_diff(date_create($r->due_on) ?: now(), date_create($today) ?: now())->days : 0,
                'paid_at' => $r->paid_at, 'reminded' => $r->reminded_on === $today, 'can_drop' => $r->kind !== 'INITIAL' && ($r->kind !== 'NORMAL' || $r->part > 1) && ! ($r->status === 'PAID' && $r->method === 'ONLINE'),
            ], $items),
            'numbers' => ['late' => (string) $sum->late, 'due' => (string) $sum->due, 'owing' => (int) $sum->owing],
            // Qué pasa aquí con quien no paga
            'rule' => $this->features->mayPause() ? (string) (DB::table('sales_settings')->value('overdue') ?? 'NO_CUT') : 'NO_CUT',
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ];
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
