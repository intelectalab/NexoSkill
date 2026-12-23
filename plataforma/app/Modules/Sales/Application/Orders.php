<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\Events\OrderMoved;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Las órdenes de compra. Quien compra avisa que pagó y la institución lo confirma: solo entonces entra al curso.
 * Los montos los pone el servidor, nunca quien compra.
 */
final readonly class Orders
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private StudentDirectory $people, private CourseDirectory $courses, private CourseSeats $seats, private AuditTrail $audit) {}

    /** Pedir un curso del catálogo. Si ya lo pidió y no lo pagó, es la misma orden. */
    public function buy(string $courseId): string
    {
        $student = $this->person->id();

        return $this->context->elevate(fn (): string => DB::transaction(function () use ($courseId, $student): string {
            $this->lock();
            $price = DB::table('course_offers')->where('course_id', $courseId)->where('listed', true)->value('price');
            $course = $this->seats->brochure([$courseId])[$courseId] ?? null;
            abort_if($price === null || $course === null, 404);
            if (isset($this->courses->attended($student)[$courseId])) {
                throw ValidationException::withMessages(['course' => 'Ya estás en este curso.']);
            }
            $open = $this->openOrder($student, $courseId);

            return $open ?? $this->create($student, $student, $courseId, $course['title'], (string) $price);
        }));
    }

    /** Quien compró avisa que ya pagó. No abre nada: alguien de la institución lo confirma. */
    public function report(string $id, string $method, string $reference): void
    {
        $this->own($id);
        $this->context->elevate(fn () => DB::transaction(function () use ($id, $method, $reference): void {
            $order = $this->locked($id, ['PENDING', 'REVIEW']);
            DB::table('sales_orders')->where('id', $id)->update(['status' => 'REVIEW', 'method' => $method, 'reference' => $reference, 'reason' => null, 'reported_at' => now()]);
            // Corregir el número mientras espera no avisa otra vez
            $order->status === 'PENDING' && $this->tell($order, 'REVIEW');
        }));
    }

    public function cancelOwn(string $id): void
    {
        $this->own($id);
        $this->context->elevate(fn () => DB::transaction(function () use ($id): void {
            $this->locked($id, ['PENDING']);
            DB::table('sales_orders')->where('id', $id)->update(['status' => 'CANCELLED', 'closed_at' => now()]);
        }));
    }

    /** Una venta que se cobró fuera de la plataforma: queda pagada y el alumno entra. */
    public function register(string $studentId, string $courseId, string $amount, string $method, ?string $reference): string
    {
        return DB::transaction(function () use ($studentId, $courseId, $amount, $method, $reference): string {
            $this->lock();
            if ($this->people->only([$studentId]) === []) {
                throw ValidationException::withMessages(['student_id' => 'Elige a quien compra.']);
            }
            $course = $this->seats->brochure([$courseId])[$courseId] ?? throw ValidationException::withMessages(['course_id' => 'Elige un curso publicado.']);
            // Si ya lo había pedido, se cobra esa orden solo cuando el monto es el mismo; si no, se reemplaza
            $open = $this->openOrder($studentId, $courseId);
            if ($open !== null) {
                DB::table('sales_orders')->where('id', $open)->update(['status' => 'CANCELLED', 'closed_at' => now(), 'reason' => 'Se registró la venta en la institución.']);
            }
            $id = $this->create($studentId, $this->person->id(), $courseId, $course['title'], $amount);
            $this->pay($this->locked($id, ['PENDING']), $method, $reference);
            $this->audit->note('sale.registered', 'sale', $id, ['name' => $course['title'], 'student' => $studentId]);

            return $id;
        });
    }

    /** Sin decir cómo pagó, vale lo que avisó quien compró. */
    public function confirm(string $id, ?string $method, ?string $reference): void
    {
        DB::transaction(function () use ($id, $method, $reference): void {
            $order = $this->locked($id, ['PENDING', 'REVIEW']);
            $how = $method ?? $order->method ?? throw ValidationException::withMessages(['method' => 'Elige cómo pagó.']);
            $this->pay($order, $how, $method === null ? $order->reference : $reference);
            $this->audit->note('sale.confirmed', 'sale', $id, ['name' => "N.º {$order->number}"]);
        });
    }

    /** El pago avisado no se encontró. La orden sigue abierta para que lo corrija. */
    public function reject(string $id, string $reason): void
    {
        DB::transaction(function () use ($id, $reason): void {
            $order = $this->locked($id, ['REVIEW']);
            DB::table('sales_orders')->where('id', $id)->update(['status' => 'PENDING', 'reason' => $reason]);
            $this->audit->note('sale.rejected', 'sale', $id, ['name' => "N.º {$order->number}", 'reason' => $reason]);
            $this->tell($order, 'REJECTED', $reason);
        });
    }

    /** Si estaba pagada, sale del curso al que entró con ella. Su avance se guarda. */
    public function annul(string $id, string $reason): void
    {
        DB::transaction(function () use ($id, $reason): void {
            $order = $this->locked($id, ['PENDING', 'REVIEW', 'PAID']);
            $to = $order->status === 'PAID' ? 'REFUNDED' : 'CANCELLED';
            DB::table('sales_orders')->where('id', $id)->update(['status' => $to, 'closed_at' => now(), 'reason' => $reason]);
            foreach (DB::table('sales_order_items')->where('order_id', $id)->where('enrolled', true)->whereNotNull('course_id')->pluck('course_id') as $course) {
                // Otra venta pagada del mismo curso lo mantiene dentro
                $paidAgain = DB::table('sales_order_items as i')->join('sales_orders as o', 'o.id', '=', 'i.order_id')->where('o.student_id', $order->student_id)->where('o.status', 'PAID')->where('i.course_id', $course)->exists();
                $paidAgain || $this->seats->remove((string) $course, $order->student_id);
            }
            $this->audit->note('sale.annulled', 'sale', $id, ['name' => "N.º {$order->number}", 'reason' => $reason]);
            $this->tell($order, $to, $reason);
        });
    }

    /** @return list<array<string, mixed>> */
    public function mine(): array
    {
        $rows = DB::table('sales_orders')->where('student_id', $this->person->id())->orderByDesc('number')->limit(100)->get()->all();

        return $this->shown(array_values($rows));
    }

    /**
     * Las órdenes abiertas de quien compra, por curso.
     *
     * @return array<string, array{id: string, status: string}>
     */
    public function openByCourse(): array
    {
        return DB::table('sales_orders as o')->join('sales_order_items as i', 'i.order_id', '=', 'o.id')->where('o.student_id', $this->person->id())->whereIn('o.status', ['PENDING', 'REVIEW'])->whereNotNull('i.course_id')
            ->get(['i.course_id', 'o.id', 'o.status'])->mapWithKeys(fn (stdClass $r): array => [(string) $r->course_id => ['id' => (string) $r->id, 'status' => (string) $r->status]])->all();
    }

    /** @return array{data: list<array<string, mixed>>, waiting: int, month: array{total: string, count: int}, meta: array{total: int, page: int, pages: int}} */
    public function page(string $status, string $search): array
    {
        $page = DB::table('sales_orders')->whereIn('status', $status === 'CANCELLED' ? ['CANCELLED', 'REFUNDED'] : [$status])
            ->when($search !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereIn('student_id', array_column($this->people->search($search, limit: 200), 'id'))
                ->orWhereRaw('lower(reference) = lower(?)', [$search])->orWhereRaw('number::text = ?', [ltrim($search, '#0')])))
            // Lo que espera confirmación, de lo más antiguo a lo más nuevo
            ->orderBy($status === 'REVIEW' ? 'reported_at' : 'number', $status === 'REVIEW' ? 'asc' : 'desc')->orderBy('id')->paginate(25);
        $month = DB::table('sales_orders')->where('status', 'PAID')->where('paid_at', '>', now()->subDays(30))->selectRaw('coalesce(sum(total), 0)::numeric(12,2)::text as total, count(*) as count')->first();

        return [
            'data' => $this->shown(array_values($page->items()), names: true),
            'waiting' => DB::table('sales_orders')->where('status', 'REVIEW')->count(),
            'month' => ['total' => (string) ($month->total ?? '0.00'), 'count' => (int) ($month->count ?? 0)],
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ];
    }

    /** @return array<string, mixed> */
    public function find(string $id): array
    {
        return $this->shown([DB::table('sales_orders')->where('id', $id)->first() ?? abort(404)], names: $this->person->isAdministrator())[0];
    }

    private function pay(stdClass $order, string $method, ?string $reference): void
    {
        try {
            // En su propio punto de retorno: si el número está repetido, lo demás de la transacción sigue en pie
            DB::transaction(fn () => DB::table('sales_orders')->where('id', $order->id)->update(['status' => 'PAID', 'method' => $method, 'reference' => $reference, 'reason' => null, 'paid_at' => now(), 'confirmed_by' => $this->person->id()]));
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['reference' => 'Ese número de operación ya pagó otra orden.']);
        }
        foreach (DB::table('sales_order_items')->where('order_id', $order->id)->whereNotNull('course_id')->get(['id', 'course_id']) as $item) {
            if ($this->seats->enroll((string) $item->course_id, [$order->student_id], 'sale') > 0) {
                DB::table('sales_order_items')->where('id', $item->id)->update(['enrolled' => true]);
            }
        }
        $this->tell($order, 'PAID');
    }

    private function create(string $studentId, string $by, string $courseId, string $title, string $price): string
    {
        $id = (string) Str::uuid();
        $tenant = $this->context->tenantId();
        $last = DB::table('sales_orders')->max('number');
        DB::table('sales_orders')->insert(['id' => $id, 'tenant_id' => $tenant, 'number' => (is_numeric($last) ? (int) $last : 0) + 1, 'student_id' => $studentId, 'total' => $price, 'created_by' => $by]);
        DB::table('sales_order_items')->insert(['tenant_id' => $tenant, 'order_id' => $id, 'course_id' => $courseId, 'title' => $title, 'price' => $price]);

        return $id;
    }

    private function openOrder(string $studentId, string $courseId): ?string
    {
        $id = DB::table('sales_orders as o')->join('sales_order_items as i', 'i.order_id', '=', 'o.id')->where('o.student_id', $studentId)->where('i.course_id', $courseId)->whereIn('o.status', ['PENDING', 'REVIEW'])->value('o.id');

        return is_string($id) ? $id : null;
    }

    /** Dos compras a la vez no se llevan el mismo número ni abren dos órdenes del mismo curso. */
    private function lock(): void
    {
        DB::select('select pg_advisory_xact_lock(hashtext(?))', ["sales{$this->context->tenantId()}"]);
    }

    private function own(string $id): void
    {
        abort_unless(DB::table('sales_orders')->where('id', $id)->where('student_id', $this->person->id())->exists(), 404);
    }

    /** @param list<string> $from en qué estados se puede hacer */
    private function locked(string $id, array $from): stdClass
    {
        $order = DB::table('sales_orders')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
        if (! in_array($order->status, $from, true)) {
            throw ValidationException::withMessages(['order' => 'Esta orden ya cambió. Vuelve a abrir la página para verla como está.']);
        }

        return $order;
    }

    /** @param 'REVIEW'|'PAID'|'REJECTED'|'CANCELLED'|'REFUNDED' $to */
    private function tell(stdClass $order, string $to, ?string $reason = null): void
    {
        $title = implode(', ', DB::table('sales_order_items')->where('order_id', $order->id)->orderBy('title')->pluck('title')->all());
        DB::afterCommit(fn () => event(new OrderMoved($order->id, $order->student_id, $to, $title, $order->number, $reason)));
    }

    /**
     * @param  list<stdClass>  $rows
     * @return list<array<string, mixed>>
     */
    private function shown(array $rows, bool $names = false): array
    {
        $items = DB::table('sales_order_items')->whereIn('order_id', array_column($rows, 'id'))->orderBy('title')->get(['order_id', 'course_id', 'title', 'price'])->groupBy('order_id');
        $people = $names ? $this->people->describe(array_values(array_unique(array_column($rows, 'student_id')))) : [];

        return array_map(function (stdClass $o) use ($items, $people, $names): array {
            $p = $people[$o->student_id] ?? null;

            return [
                'id' => $o->id, 'number' => $o->number, 'total' => $o->total, 'status' => $o->status, 'method' => $o->method, 'reference' => $o->reference, 'reason' => $o->reason, 'at' => $o->created_at, 'paid_at' => $o->paid_at,
                'items' => array_map(fn (stdClass $i): array => ['course_id' => $i->course_id, 'title' => $i->title, 'price' => $i->price], array_values(($items->get($o->id) ?? collect())->all())),
                ...($names ? ['who' => $p === null ? '' : "{$p['first_name']} {$p['last_name']}"] : []),
            ];
        }, $rows);
    }
}
