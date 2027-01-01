<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\ModulePlan;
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

/** Las ventas de la institución en una lista que se busca, se filtra, se ordena y se descarga, siempre sobre todas y no solo sobre las que se ven. */
final readonly class OrderList
{
    public const array METHODS = ['YAPE' => 'Yape', 'PLIN' => 'Plin', 'TRANSFER' => 'Transferencia', 'DEPOSIT' => 'Depósito', 'CASH' => 'Efectivo', 'CARD' => 'Tarjeta', 'ONLINE' => 'Pago en línea'];

    private const array STATES = ['PENDING' => 'Sin pagar', 'REVIEW' => 'Por confirmar', 'PAID' => 'Pagada', 'CANCELLED' => 'Anulada', 'REFUNDED' => 'Anulada, ya pagada'];

    private const array TABS = ['REVIEW' => 'Por confirmar', 'PENDING' => 'Sin pagar', 'PAID' => 'Pagadas', 'CANCELLED' => 'Anuladas'];

    private const array SORTS = ['number', 'who', 'course', 'amount', 'method', 'date'];

    /** Los cursos de una venta, en un solo texto. */
    private const string TITLE = "coalesce(o.bundle_title, (select string_agg(i.title, ', ' order by i.title) from sales_order_items i where i.order_id = o.id))";

    /** Lo que se avisó junto sale en un solo renglón, con todo su monto. */
    private const string TOGETHER = "(o.total + coalesce((select sum(w.total) from sales_orders w where w.paid_with = o.id and w.status = 'REVIEW'), 0))";

    /** La caja es de quien registró el pago; lo que no se cobró, de quien registró la venta. Vacío: lo pidió o lo pagó en línea quien compra. */
    private const string BY = '(case when o.paid_at is not null then o.confirmed_by when o.created_by <> o.student_id then o.created_by end)';

    public function __construct(private Orders $orders, private StudentDirectory $people, private Calendar $calendar) {}

    /** @return array{data: list<array<string, mixed>>, waiting: int, sum: array{total: string, count: int}, month: array{total: string, count: int}, late: array{total: string, count: int}, meta: array{total: int, page: int, pages: int}} */
    public function page(Request $request): array
    {
        $f = self::read($request);
        $page = $this->sorted($f)->selectRaw('o.*, '.self::BY.' as registered_by')->paginate(25);
        // Lo que pagó cada quien y lo que pagaron las empresas
        $paid = DB::table('sales_orders')->where('status', 'PAID')->select(['total', 'paid_at'])->unionAll(DB::table('sales_company_dues')->where('status', 'PAID')->select(['total', 'paid_at']));
        $month = DB::query()->fromSub($paid, 'p')->where('paid_at', '>', now()->subDays(30))->selectRaw('coalesce(sum(total), 0)::numeric(12,2)::text as total, count(*) as count')->first();
        // Una compra en cuotas que nunca empezó a pagarse no es deuda
        $late = DB::table('sales_orders as o')->where('o.status', 'PENDING')->where('o.due_on', '<', $this->calendar->today())
            ->where(fn (Builder $w) => $w->where('o.by_hand', true)->orWhereExists(fn (Builder $q) => $q->from('sales_orders as p')->whereColumn('p.plan_id', 'o.plan_id')->where('p.status', 'PAID')))
            ->selectRaw('coalesce(sum(o.total), 0)::numeric(12,2)::text as total, count(distinct o.student_id) as count')->first();

        return [
            'data' => $this->shown(array_values($page->items())),
            'waiting' => DB::table('sales_orders')->where('status', 'REVIEW')->whereNull('paid_with')->count(),
            'sum' => $this->sum($f),
            'month' => ['total' => (string) ($month->total ?? '0.00'), 'count' => (int) ($month->count ?? 0)],
            'late' => ['total' => (string) ($late->total ?? '0.00'), 'count' => (int) ($late->count ?? 0)],
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ];
    }

    /** @return array{courses: list<array{id: string, title: string}>, people: list<array{id: string, name: string}>} entre qué se puede filtrar: los cursos que se vendieron y quienes registraron algo */
    public function options(): array
    {
        /** @var list<string> $staff */
        $staff = DB::table('sales_orders as o')->whereRaw(self::BY.' is not null')->distinct()->pluck(DB::raw(self::BY.' as id'))->all();
        $people = $this->names($staff);
        asort($people);

        return [
            'courses' => array_values(DB::table('courses as c')->whereExists(fn (Builder $q) => $q->from('sales_order_items as i')->whereColumn('i.course_id', 'c.id'))
                ->orWhereExists(fn (Builder $q) => $q->from('sales_company_items as i')->whereColumn('i.course_id', 'c.id'))->orderBy('c.title')->orderBy('c.id')->get(['c.id', 'c.title'])
                ->map(fn (stdClass $c): array => ['id' => (string) $c->id, 'title' => (string) $c->title])->all()),
            'people' => array_map(fn (string $id, string $name): array => ['id' => $id, 'name' => $name], array_keys($people), array_values($people)),
        ];
    }

    /** Lo filtrado, entero, con sus filtros y su total escritos arriba. */
    public function sheet(Request $request): BinaryFileResponse
    {
        $f = self::read($request);
        $sum = $this->sum($f);

        return ListSheet::download('ventas.xlsx', 'Ventas y pagos', [...$this->told($f), ['Ventas', $sum['count']], ['Total en '.LocalMoney::currency()->value, (float) $sum['total']]],
            ['Orden', 'Alumno', 'Curso', 'Concepto', 'Monto', 'Método', 'Número de operación', 'Registrada', 'Cobrada', 'Vence', 'Estado', 'Quién registró', 'Cupón', 'Descuento', 'Motivo'], $this->lines($f));
    }

    /**
     * @param  array<string, string>  $f
     * @return Generator<int, list<string|int|float|null>>
     */
    private function lines(array $f): Generator
    {
        $zone = $this->calendar->zone();
        $time = fn (mixed $at): string => is_string($at) ? Carbon::parse($at)->setTimezone($zone)->format('Y-m-d H:i') : '';
        // El orden se resuelve una sola vez: después cada lote se lee por su id, y ninguna venta se salta ni se repite
        foreach (array_chunk($this->sorted($f)->pluck('o.id')->all(), 500) as $ids) {
            $found = DB::table('sales_orders as o')->whereIn('o.id', $ids)->selectRaw('o.*, '.self::BY.' as registered_by')->get()->keyBy('id');
            $rows = [];
            foreach ($ids as $id) {
                if (($row = $found->get($id)) !== null) {
                    // El comprobante no va en la hoja: buscar cada uno la haría lenta
                    $row->receipt_file_id = null;
                    $rows[] = $row;
                }
            }
            foreach ($this->shown($rows) as $o) {
                /** @var array{number: int, who: string, bundle: string|null, items: list<array{title: string}>, kind: string, part: int, parts: int, subscription_id: string|null, together: array{parts: int}|null, amount: string, method: string|null, reference: string|null, at: string, paid_at: string|null, due_on: string|null, status: string, by: string|null, coupon: string|null, discount: string, reason: string|null} $o */
                $concept = $o['parts'] > 1 ? ucfirst((string) preg_replace('/^(el|la) /', '', ModulePlan::name($o['kind'], $o['part'], $o['parts']))) : ($o['subscription_id'] !== null ? 'Un mes del plan' : 'Pago único');
                yield [$o['number'], $o['who'], $o['bundle'] ?? implode(', ', array_column($o['items'], 'title')), $f['status'] === 'REVIEW' && $o['together'] !== null ? "$concept y ".($o['together']['parts'] - 1).' más' : $concept, (float) $o['amount'],
                    self::METHODS[$o['method']] ?? '', $o['reference'], $time($o['at']), $time($o['paid_at']), $o['due_on'], self::STATES[$o['status']] ?? '', $o['by'], $o['coupon'], (float) $o['discount'] > 0 ? (float) $o['discount'] : null, $o['reason']];
            }
        }
    }

    /** @return array<string, string> cada filtro como se pidió; vacío, sin filtrar */
    private static function read(Request $request): array
    {
        $day = ['nullable', 'date_format:Y-m-d'];
        $amount = ['nullable', 'numeric', 'decimal:0,2', 'between:0,9999999999'];
        $request->validate(['status' => ['nullable', Rule::in(array_keys(self::TABS))], 'q' => ['nullable', 'string', 'max:100'], 'page' => ['nullable', 'integer', 'between:1,100000'], 'method' => ['nullable', Rule::in(array_keys(self::METHODS))],
            'course' => ['nullable', 'uuid'], 'by' => ['nullable', 'uuid'], 'on' => ['nullable', 'in:PAID,CREATED'], 'from' => $day, 'to' => $day, 'min' => $amount, 'max' => $amount, 'sort' => ['nullable', Rule::in(self::SORTS)], 'down' => ['nullable', 'boolean']]);
        $f = [];
        foreach (['status', 'q', 'method', 'course', 'by', 'on', 'from', 'to', 'min', 'max', 'sort'] as $name) {
            $f[$name] = $request->string($name)->squish()->value();
        }
        $f['status'] = $f['status'] ?: 'REVIEW';
        // Solo lo pagado tiene fecha de cobro: en las demás manda el día en que se registró
        $f['on'] = $f['status'] === 'PAID' && $f['on'] !== 'CREATED' ? 'PAID' : 'CREATED';

        return [...$f, 'down' => $request->boolean('down') ? '1' : ''];
    }

    /** @param array<string, string> $f */
    private function filtered(array $f): Builder
    {
        $zone = $this->calendar->zone();
        $date = $f['on'] === 'PAID' ? 'o.paid_at' : 'o.created_at';
        $amount = self::amount($f);

        return DB::table('sales_orders as o')->whereIn('o.status', $f['status'] === 'CANCELLED' ? ['CANCELLED', 'REFUNDED'] : [$f['status']])
            // Lo que se avisó junto se confirma junto: sale una sola vez
            ->when($f['status'] === 'REVIEW', fn (Builder $q) => $q->whereNull('o.paid_with'))
            ->when($f['q'] !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $this->people->named($w, 'o.student_id', $f['q'])
                ->orWhereRaw('lower(o.reference) = lower(?)', [$f['q']])->orWhereRaw('o.number::text = ?', [ltrim($f['q'], '#0')])))
            ->when($f['method'] !== '', fn (Builder $q) => $q->where('o.method', $f['method']))
            ->when($f['course'] !== '', fn (Builder $q) => $q->whereExists(fn (Builder $i) => $i->from('sales_order_items as c')->whereColumn('c.order_id', 'o.id')->where('c.course_id', $f['course'])))
            ->when($f['by'] !== '', fn (Builder $q) => $q->whereRaw(self::BY.' = ?', [$f['by']]))
            ->when($f['from'] !== '', fn (Builder $q) => $q->where($date, '>=', Carbon::parse($f['from'], $zone)->utc()))
            ->when($f['to'] !== '', fn (Builder $q) => $q->where($date, '<', Carbon::parse($f['to'], $zone)->addDay()->utc()))
            ->when($f['min'] !== '', fn (Builder $q) => $q->whereRaw("$amount >= ?::numeric", [$f['min']]))
            ->when($f['max'] !== '', fn (Builder $q) => $q->whereRaw("$amount <= ?::numeric", [$f['max']]));
    }

    /** @param array<string, string> $f */
    private function sorted(array $f): Builder
    {
        $by = match ($f['sort']) {
            'number' => 'o.number', 'who' => $this->people->nameSql('o.student_id'), 'course' => 'lower('.self::TITLE.')', 'amount' => self::amount($f), 'method' => 'o.method', 'date' => $f['on'] === 'PAID' ? 'o.paid_at' : 'o.created_at',
            // Lo que espera, de lo más antiguo a lo más nuevo; lo que vence, por su fecha
            default => match ($f['status']) {
                'REVIEW' => 'o.reported_at', 'PENDING' => 'o.due_on', default => null
            },
        };

        return $this->filtered($f)->when($by !== null, fn (Builder $q) => $q->orderByRaw($by.($f['down'] !== '' && $f['sort'] !== '' ? ' desc' : ' asc').' nulls last'))->orderByDesc('o.number');
    }

    /** @param array<string, string> $f */
    private static function amount(array $f): string
    {
        return $f['status'] === 'REVIEW' ? self::TOGETHER : 'o.total';
    }

    /**
     * @param  array<string, string>  $f
     * @return array{total: string, count: int}
     */
    private function sum(array $f): array
    {
        $sum = $this->filtered($f)->selectRaw('coalesce(sum('.self::amount($f).'), 0)::numeric(14,2)::text as total, count(*) as count')->sole();

        return ['total' => (string) $sum->total, 'count' => (int) $sum->count];
    }

    /**
     * Cada venta con el monto que cuenta en la lista y quién la registró.
     *
     * @param  list<stdClass>  $rows
     * @return list<array<string, mixed>>
     */
    private function shown(array $rows): array
    {
        $names = $this->names(array_values(array_unique(array_filter(array_column($rows, 'registered_by')))));

        return array_map(fn (array $o, stdClass $row): array => [...$o, 'amount' => $row->status === 'REVIEW' && is_array($o['together']) ? $o['together']['total'] : $o['total'], 'by' => $names[$row->registered_by ?? ''] ?? null], $this->orders->forStaff($rows), $rows);
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, string>
     */
    private function names(array $ids): array
    {
        return array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $this->people->describe($ids));
    }

    /**
     * @param  array<string, string>  $f
     * @return list<array{string, string}> los filtros puestos, en palabras
     */
    private function told(array $f): array
    {
        $dates = $f['on'] === 'PAID' ? 'Cobradas' : 'Registradas';
        $told = ['Estado' => self::TABS[$f['status']], 'Búsqueda' => $f['q'], 'Método' => self::METHODS[$f['method']] ?? '', 'Curso' => $f['course'] === '' ? '' : (string) DB::table('courses')->where('id', $f['course'])->value('title'),
            "$dates desde" => $f['from'], "$dates hasta" => $f['to'], 'Monto desde' => $f['min'], 'Monto hasta' => $f['max'], 'Quién registró' => $f['by'] === '' ? '' : ($this->names([$f['by']])[$f['by']] ?? '')];
        $told = array_filter($told, fn (string $said): bool => $said !== '');

        return array_map(fn (string $name, string $said): array => [$name, $said], array_keys($told), array_values($told));
    }
}
