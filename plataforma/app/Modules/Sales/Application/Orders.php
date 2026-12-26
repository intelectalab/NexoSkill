<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\Events\OrderMoved;
use App\Modules\Sales\Domain\Money;
use App\Modules\Sales\Domain\Product;
use App\Modules\Sales\Domain\Terms;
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
    /** Minutos que se espera antes de dar por perdida la respuesta de un pago en línea. */
    public const int ONLINE_WAIT = 15;

    public function __construct(private TenantContext $context, private CurrentPerson $person, private StudentDirectory $people, private CourseDirectory $courses, private CourseSeats $seats, private AuditTrail $audit, private Offers $offers, private Coupons $coupons, private Calendar $calendar, private Coverage $coverage, private Subscriptions $subscriptions) {}

    /** Pedir algo del catálogo. Si ya lo pidió y no lo pagó, es la misma orden, salvo que ahora la quiera de otra forma. */
    public function buy(string $id, bool $isBundle, int $parts, string $coupon): string
    {
        $student = $this->person->id();

        return $this->context->elevate(fn (): string => DB::transaction(function () use ($id, $isBundle, $parts, $coupon, $student): string {
            $this->lock();
            $product = $this->offers->listed($id, $isBundle) ?? abort(404);
            if (array_diff_key($product->courses, $this->courses->attended($student)) === []) {
                throw ValidationException::withMessages(['course' => $isBundle ? 'Ya estás en todos los cursos de este paquete.' : 'Ya estás en este curso.']);
            }
            $closed = $this->seats->closed(array_keys($product->courses));
            if ($closed !== []) {
                throw ValidationException::withMessages(['course' => reset($closed)]);
            }
            if ($parts > $product->maxParts) {
                throw ValidationException::withMessages(['parts' => 'Elige en cuántas cuotas.']);
            }
            $open = $this->openOrder($student, $product);
            if ($open !== null) {
                // Con algo ya pagado o avisado no se cambia de forma: las cuotas que debe siguen
                if ($this->plan($open)->whereIn('status', ['REVIEW', 'PAID'])->exists() || $this->isCharging($open) || ((int) $open->parts === $parts && ($coupon === '' || $open->coupon_code === mb_strtoupper($coupon)))) {
                    return (string) $open->id;
                }
                $this->close($open, 'CANCELLED', null);
            }

            return $this->create($student, $student, $product, $this->coupons->apply($product, $parts, $coupon));
        }));
    }

    /** Suscribirse a un plan por mes: la orden del primer mes. Se activa cuando se confirma ese pago. */
    public function subscribe(string $planId): string
    {
        $student = $this->person->id();

        return $this->context->elevate(fn (): string => DB::transaction(function () use ($planId, $student): string {
            $this->lock();

            return $this->bill($this->subscriptions->start($student, $planId, anyPlan: false), null, $student);
        }));
    }

    /** Alguien pagó en la institución el primer mes de un plan. */
    public function registerPlan(string $studentId, string $planId, string $method, ?string $reference): void
    {
        DB::transaction(function () use ($studentId, $planId, $method, $reference): void {
            $this->lock();
            if ($this->people->only([$studentId]) === []) {
                throw ValidationException::withMessages(['student_id' => 'Elige a quien se suscribe.']);
            }
            $plan = $this->subscriptions->start($studentId, $planId, anyPlan: true);
            $order = $this->bill($plan, null, $this->person->id());
            $this->pay($this->locked($order, ['PENDING', 'REVIEW']), $method, $reference, $this->person->id());
            $this->audit->note('sale.registered', 'sale', $order, ['name' => $plan->title, 'student' => $studentId]);
        });
    }

    /**
     * La orden de un mes. Si ya hay una sin pagar, es esa.
     *
     * @param  string|null  $dueOn  null: el primer mes, que se paga al pedirlo
     * @param  string|null  $by  null: la pide la plataforma, a nombre de quien está suscrito
     */
    public function bill(stdClass $subscription, ?string $dueOn, ?string $by): string
    {
        $open = DB::table('sales_orders')->where('subscription_id', $subscription->id)->whereIn('status', ['PENDING', 'REVIEW'])->value('id');
        if ($open !== null) {
            return (string) $open;
        }
        $id = (string) Str::uuid();
        $tenant = $this->context->tenantId();
        DB::table('sales_orders')->insert(['id' => $id, 'tenant_id' => $tenant, 'number' => $this->lastNumber() + 1, 'student_id' => $subscription->student_id, 'total' => $subscription->price, 'created_by' => $by ?? $subscription->student_id, 'subscription_id' => $subscription->id, 'due_on' => $dueOn]);
        DB::table('sales_order_items')->insert(['tenant_id' => $tenant, 'order_id' => $id, 'course_id' => null, 'title' => $subscription->title, 'price' => $subscription->price]);

        return $id;
    }

    /** @return array{price: string, discount: string, total: string} lo que costaría, sin pedir nada */
    public function quote(string $id, bool $isBundle, string $coupon): array
    {
        return $this->context->elevate(function () use ($id, $isBundle, $coupon): array {
            $product = $this->offers->listed($id, $isBundle) ?? abort(404);
            $terms = $this->coupons->apply($product, 1, $coupon);

            return ['price' => Money::text($product->price), 'discount' => Money::text($terms->discount), 'total' => Money::text($terms->total)];
        });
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

    /** Con una cuota ya pagada no se arrepiente solo: lo ve con la institución. */
    public function cancelOwn(string $id): void
    {
        $this->own($id);
        $this->context->elevate(fn () => DB::transaction(function () use ($id): void {
            $order = $this->locked($id, ['PENDING']);
            if ($this->plan($order)->whereIn('status', ['REVIEW', 'PAID'])->exists()) {
                throw ValidationException::withMessages(['order' => 'Ya avisaste o pagaste una cuota. Para anular la compra, escribe a tu institución.']);
            }
            $this->close($order, 'CANCELLED', null);
            $order->subscription_id !== null && $this->subscriptions->orderClosed((string) $order->subscription_id, wasPaid: false);
        }));
    }

    /** Una venta que se cobró fuera de la plataforma: su primera cuota queda pagada y el alumno entra. */
    public function register(string $studentId, string $productId, bool $isBundle, string $amount, int $parts, string $method, ?string $reference): string
    {
        return DB::transaction(function () use ($studentId, $productId, $isBundle, $amount, $parts, $method, $reference): string {
            $this->lock();
            if ($this->people->only([$studentId]) === []) {
                throw ValidationException::withMessages(['student_id' => 'Elige a quien compra.']);
            }
            $product = $this->offers->any($productId, $isBundle) ?? throw ValidationException::withMessages(['product_id' => 'Elige qué compra.']);
            $open = $this->openOrder($studentId, $product);
            if ($open !== null) {
                if ($this->plan($open)->where('status', 'PAID')->exists()) {
                    throw ValidationException::withMessages(['product_id' => 'Ya lo está pagando en cuotas. Confirma la cuota que sigue, o anula esa venta.']);
                }
                $this->notCharging($open);
                $this->close($open, 'CANCELLED', 'Se registró la venta en la institución.');
            }
            $id = $this->create($studentId, $this->person->id(), $product, new Terms(Money::cents($amount), $parts));
            $this->pay($this->locked($id, ['PENDING']), $method, $reference, $this->person->id());
            $this->audit->note('sale.registered', 'sale', $id, ['name' => $product->title, 'student' => $studentId]);

            return $id;
        });
    }

    /** Sin decir cómo pagó, vale lo que avisó quien compró. */
    public function confirm(string $id, ?string $method, ?string $reference): void
    {
        DB::transaction(function () use ($id, $method, $reference): void {
            $order = $this->locked($id, ['PENDING', 'REVIEW']);
            $how = $method ?? $order->method ?? throw ValidationException::withMessages(['method' => 'Elige cómo pagó.']);
            $this->pay($order, $how, $method === null ? $order->reference : $reference, $this->person->id());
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

    /** Anula la compra entera, con todas sus cuotas. Si había algo pagado, sale de los cursos a los que entró. Su avance se guarda. */
    public function annul(string $id, string $reason): void
    {
        DB::transaction(function () use ($id, $reason): void {
            $order = $this->locked($id, ['PENDING', 'REVIEW', 'PAID']);
            $paid = $this->plan($order)->where('status', 'PAID')->exists();
            $courses = DB::table('sales_order_items')->whereIn('order_id', $this->plan($order)->select('id'))->where('enrolled', true)->whereNotNull('course_id')->distinct()->pluck('course_id');
            $this->close($order, 'REFUNDED', $reason);
            foreach ($courses as $course) {
                $this->coverage->release((string) $course, (string) $order->student_id);
            }
            $order->subscription_id !== null && $this->subscriptions->orderClosed((string) $order->subscription_id, $paid);
            $this->audit->note('sale.annulled', 'sale', $id, ['name' => "N.º {$order->number}", 'reason' => $reason]);
            $this->tell($order, $paid ? 'REFUNDED' : 'CANCELLED', $reason);
        });
    }

    /** @return array{student_id: string, number: int, total: string, title: string, course_id: string|null, plan: bool} una orden suya que falta pagar */
    public function payable(string $id): array
    {
        $this->own($id);
        $order = DB::table('sales_orders')->where('id', $id)->where('status', 'PENDING')->first() ?? throw ValidationException::withMessages(['order' => 'Esta orden ya no se puede pagar. Mira en tus compras cómo quedó.']);
        $items = DB::table('sales_order_items')->where('order_id', $id)->orderBy('title')->pluck('title', 'course_id');

        return ['student_id' => (string) $order->student_id, 'number' => (int) $order->number, 'total' => (string) $order->total, 'title' => (string) ($order->bundle_title ?? $items->implode(', ')), 'course_id' => $order->bundle_title === null ? ((string) $items->keys()->first() ?: null) : null, 'plan' => $order->subscription_id !== null];
    }

    /** Aparta la orden para cobrarla en línea: nadie más la paga ni la anula mientras tanto. */
    public function hold(string $id): void
    {
        $this->locked($id, ['PENDING']);
    }

    /** La pasarela cobró. Si mientras tanto la orden se cerró, la institución tiene que saber que hay dinero por devolver. */
    public function paidOnline(string $id, string $chargeId): void
    {
        $this->lock();
        $order = DB::table('sales_orders')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
        $isOpen = in_array($order->status, ['PENDING', 'REVIEW'], true);
        if ($isOpen) {
            $this->pay($order, 'ONLINE', $chargeId, null);
        } else {
            $this->tell($order, 'EXTRA', $chargeId);
        }
        $this->audit->note($isOpen ? 'sale.paid_online' : 'sale.paid_twice', 'sale', $id, ['name' => "N.º {$order->number}", 'charge' => $chargeId]);
    }

    /** @return list<array<string, mixed>> */
    public function mine(): array
    {
        $rows = DB::table('sales_orders')->where('student_id', $this->person->id())->orderByDesc('number')->limit(300)->get()->all();

        return $this->shown(array_values($rows));
    }

    /**
     * Lo que ya pidió y no terminó de pagar, por curso o por paquete.
     *
     * @return array<string, array{id: string, status: string}>
     */
    public function openByProduct(): array
    {
        return DB::table('sales_orders as o')->join('sales_order_items as i', 'i.order_id', '=', 'o.id')->where('o.student_id', $this->person->id())->whereIn('o.status', ['PENDING', 'REVIEW'])->whereNull('o.subscription_id')
            ->orderByDesc('o.number')->get([DB::raw('coalesce(o.bundle_id, i.course_id) as product'), 'o.id', 'o.status'])
            // Una cuota por confirmar pesa más que las que siguen
            ->sortBy(fn (stdClass $r): int => $r->status === 'REVIEW' ? 1 : 0)
            ->mapWithKeys(fn (stdClass $r): array => [(string) $r->product => ['id' => (string) $r->id, 'status' => (string) $r->status]])->all();
    }

    /** @return array{data: list<array<string, mixed>>, waiting: int, month: array{total: string, count: int}, late: array{total: string, count: int}, meta: array{total: int, page: int, pages: int}} */
    public function page(string $status, string $search): array
    {
        $page = DB::table('sales_orders')->whereIn('status', $status === 'CANCELLED' ? ['CANCELLED', 'REFUNDED'] : [$status])
            ->when($search !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereIn('student_id', array_column($this->people->search($search, limit: 200), 'id'))
                ->orWhereRaw('lower(reference) = lower(?)', [$search])->orWhereRaw('number::text = ?', [ltrim($search, '#0')])))
            // Lo que espera, de lo más antiguo a lo más nuevo; lo que vence, por su fecha
            ->when($status === 'REVIEW', fn (Builder $q) => $q->orderBy('reported_at'))->when($status === 'PENDING', fn (Builder $q) => $q->orderByRaw('due_on nulls last'))
            ->orderByDesc('number')->paginate(25);
        // Lo que pagó cada quien y lo que pagaron las empresas
        $paid = DB::table('sales_orders')->where('status', 'PAID')->select(['total', 'paid_at'])->unionAll(DB::table('sales_company_deals')->where('status', 'PAID')->select(['total', 'paid_at']));
        $month = DB::query()->fromSub($paid, 'p')->where('paid_at', '>', now()->subDays(30))->selectRaw('coalesce(sum(total), 0)::numeric(12,2)::text as total, count(*) as count')->first();

        // Una compra en cuotas que nunca empezó a pagarse no es deuda
        $late = DB::table('sales_orders as o')->where('o.status', 'PENDING')->where('o.due_on', '<', $this->calendar->today())
            ->whereExists(fn (Builder $q) => $q->from('sales_orders as p')->whereColumn('p.plan_id', 'o.plan_id')->where('p.status', 'PAID'))
            ->selectRaw('coalesce(sum(o.total), 0)::numeric(12,2)::text as total, count(distinct o.student_id) as count')->first();

        return [
            'data' => $this->shown(array_values($page->items()), names: true),
            'waiting' => DB::table('sales_orders')->where('status', 'REVIEW')->count(),
            'month' => ['total' => (string) ($month->total ?? '0.00'), 'count' => (int) ($month->count ?? 0)],
            'late' => ['total' => (string) ($late->total ?? '0.00'), 'count' => (int) ($late->count ?? 0)],
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ];
    }

    /** @return array<string, mixed> */
    public function find(string $id): array
    {
        return $this->shown([DB::table('sales_orders')->where('id', $id)->first() ?? abort(404)], names: $this->person->isAdministrator())[0];
    }

    /** @param string|null $by quién lo confirmó; nadie, si se pagó en línea */
    private function pay(stdClass $order, string $method, ?string $reference, ?string $by): void
    {
        try {
            // En su propio punto de retorno: si el número está repetido, lo demás de la transacción sigue en pie
            DB::transaction(fn () => DB::table('sales_orders')->where('id', $order->id)->update(['status' => 'PAID', 'method' => $method, 'reference' => $reference, 'reason' => null, 'paid_at' => now(), 'confirmed_by' => $by]));
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['reference' => 'Ese número de operación ya pagó otra orden.']);
        }
        foreach (DB::table('sales_order_items')->where('order_id', $order->id)->whereNotNull('course_id')->get(['id', 'course_id']) as $item) {
            if ($this->seats->enroll((string) $item->course_id, [$order->student_id], 'sale') > 0) {
                DB::table('sales_order_items')->where('id', $item->id)->update(['enrolled' => true]);
            }
        }
        $order->subscription_id !== null && $this->subscriptions->paid((string) $order->subscription_id);
        $this->tell($order, 'PAID', online: $by === null);
    }

    /** Una orden, o una por cuota: la primera se paga hoy y las demás, cada mes. */
    private function create(string $studentId, string $by, Product $product, Terms $terms): string
    {
        $tenant = $this->context->tenantId();
        $number = $this->lastNumber();
        $plan = $terms->parts > 1 ? (string) Str::uuid() : null;
        $ids = [];
        foreach (Money::split($terms->total, $terms->parts) as $i => $amount) {
            if ($amount < count($product->courses)) {
                throw ValidationException::withMessages(['amount' => 'El monto es muy pequeño para repartirlo.', 'parts' => 'El monto es muy pequeño para tantas cuotas.']);
            }
            $ids[] = $id = (string) Str::uuid();
            DB::table('sales_orders')->insert([
                'id' => $id, 'tenant_id' => $tenant, 'number' => $number + $i + 1, 'student_id' => $studentId, 'total' => Money::text($amount), 'created_by' => $by,
                'bundle_id' => $product->isBundle ? $product->id : null, 'bundle_title' => $product->isBundle ? $product->title : null,
                'coupon_id' => $terms->couponId, 'coupon_code' => $terms->couponCode, 'discount' => Money::text($i === 0 ? $terms->discount : 0),
                'plan_id' => $plan, 'part' => $i + 1, 'parts' => $terms->parts, 'due_on' => $plan === null ? null : $this->calendar->inMonths($i),
            ]);
            $prices = Money::split($amount, count($product->courses));
            foreach (array_keys($product->courses) as $n => $course) {
                DB::table('sales_order_items')->insert(['tenant_id' => $tenant, 'order_id' => $id, 'course_id' => $course, 'title' => $product->courses[$course], 'price' => Money::text($prices[$n])]);
            }
        }

        return $ids[0];
    }

    private function lastNumber(): int
    {
        $last = DB::table('sales_orders')->max('number');

        return is_numeric($last) ? (int) $last : 0;
    }

    /** Lo que esa persona ya pidió y no terminó de pagar; si es en cuotas, la que sigue. */
    private function openOrder(string $studentId, Product $product): ?stdClass
    {
        return DB::table('sales_orders as o')->where('o.student_id', $studentId)->whereIn('o.status', ['PENDING', 'REVIEW'])
            ->when($product->isBundle, fn (Builder $q) => $q->where('o.bundle_id', $product->id), fn (Builder $q) => $q->whereNull('o.bundle_title')
                ->whereExists(fn (Builder $i) => $i->from('sales_order_items as i')->whereColumn('i.order_id', 'o.id')->where('i.course_id', $product->id)))
            ->orderByRaw("o.status = 'REVIEW' desc")->orderBy('o.number')->first('o.*');
    }

    /** Esa orden, con las demás cuotas de la misma compra. */
    private function plan(stdClass $order): Builder
    {
        return DB::table('sales_orders')->when($order->plan_id === null, fn (Builder $q) => $q->where('id', $order->id), fn (Builder $q) => $q->where('plan_id', $order->plan_id));
    }

    /**
     * Cierra la compra entera: lo pagado queda devuelto y lo demás, anulado.
     *
     * @param  'CANCELLED'|'REFUNDED'  $paidTo
     */
    private function close(stdClass $order, string $paidTo, ?string $reason): void
    {
        $this->plan($order)->whereIn('status', ['PENDING', 'REVIEW'])->update(['status' => 'CANCELLED', 'closed_at' => now(), 'reason' => $reason]);
        $paidTo === 'REFUNDED' && $this->plan($order)->where('status', 'PAID')->update(['status' => 'REFUNDED', 'closed_at' => now(), 'reason' => $reason]);
    }

    /** Dos compras a la vez no se llevan el mismo número ni abren dos órdenes del mismo curso. */
    private function lock(): void
    {
        $this->coverage->lock();
    }

    private function isCharging(stdClass $order, bool $recent = false): bool
    {
        return DB::table('online_payments')->whereIn('order_id', $this->plan($order)->select('id'))->where('status', 'SENT')->when($recent, fn (Builder $q) => $q->where('created_at', '>', now()->subMinutes(self::ONLINE_WAIT)))->exists();
    }

    /** Quien compra espera a que se sepa si se cobró. La institución, solo un rato: si la pasarela no responde, puede decidir. */
    private function notCharging(stdClass $order): void
    {
        if ($this->isCharging($order, recent: $this->context->userId() !== $order->student_id)) {
            throw ValidationException::withMessages(['order' => 'Hay un pago en línea de esta compra que se está comprobando. Espera unos minutos.']);
        }
    }

    private function own(string $id): void
    {
        abort_unless(DB::table('sales_orders')->where('id', $id)->where('student_id', $this->person->id())->exists(), 404);
    }

    /** @param list<string> $from en qué estados se puede hacer */
    private function locked(string $id, array $from): stdClass
    {
        $this->lock();
        $order = DB::table('sales_orders')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
        if (! in_array($order->status, $from, true)) {
            throw ValidationException::withMessages(['order' => 'Esta orden ya cambió. Vuelve a abrir la página para verla como está.']);
        }
        $this->notCharging($order);

        return $order;
    }

    /** @param 'REVIEW'|'PAID'|'REJECTED'|'CANCELLED'|'REFUNDED'|'EXTRA' $to */
    private function tell(stdClass $order, string $to, ?string $reason = null, bool $online = false): void
    {
        $title = $order->bundle_title ?? implode(', ', DB::table('sales_order_items')->where('order_id', $order->id)->orderBy('title')->pluck('title')->all());
        // Al entrar o al anular importa la compra, no la cuota
        $title .= $order->parts > 1 && ! in_array($to, ['CANCELLED', 'REFUNDED'], true) && ($to !== 'PAID' || $order->part > 1) ? " (cuota {$order->part} de {$order->parts})" : '';
        DB::afterCommit(fn () => event(new OrderMoved($order->id, $order->student_id, $to, $title, $order->number, $reason, $order->subscription_id !== null && $order->due_on !== null ? 2 : $order->part, $online, $order->subscription_id !== null)));
    }

    /**
     * @param  list<stdClass>  $rows
     * @return list<array<string, mixed>>
     */
    private function shown(array $rows, bool $names = false): array
    {
        $items = DB::table('sales_order_items')->whereIn('order_id', array_column($rows, 'id'))->orderBy('title')->get(['order_id', 'course_id', 'title', 'price'])->groupBy('order_id');
        $people = $names ? $this->people->describe(array_values(array_unique(array_column($rows, 'student_id')))) : [];

        $today = $this->calendar->today();
        $charging = DB::table('online_payments')->whereIn('order_id', array_column($rows, 'id'))->where('status', 'SENT')->pluck('order_id')->flip();

        return array_map(function (stdClass $o) use ($items, $people, $names, $today, $charging): array {
            $p = $people[$o->student_id] ?? null;

            return [
                'id' => $o->id, 'number' => $o->number, 'total' => $o->total, 'status' => $o->status, 'method' => $o->method, 'reference' => $o->reference, 'reason' => $o->reason, 'at' => $o->created_at, 'paid_at' => $o->paid_at,
                'bundle' => $o->bundle_title, 'coupon' => $o->coupon_code, 'discount' => $o->discount, 'plan_id' => $o->plan_id, 'subscription_id' => $o->subscription_id, 'part' => $o->part, 'parts' => $o->parts, 'due_on' => $o->due_on, 'late' => $o->status === 'PENDING' && $o->due_on !== null && $o->due_on < $today,
                'checking' => $o->status === 'PENDING' && $charging->has($o->id),
                'items' => array_map(fn (stdClass $i): array => ['course_id' => $i->course_id, 'title' => $i->title, 'price' => $i->price], array_values(($items->get($o->id) ?? collect())->all())),
                ...($names ? ['who' => $p === null ? '' : "{$p['first_name']} {$p['last_name']}"] : []),
            ];
        }, $rows);
    }
}
