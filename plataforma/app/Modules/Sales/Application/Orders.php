<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Courses\Application\Contracts\HandPay;
use App\Modules\Files\Application\Contracts\FileCatalog;
use App\Modules\Files\Application\Contracts\WorkStore;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\Events\InstallmentDue;
use App\Modules\Sales\Domain\Events\OrderMoved;
use App\Modules\Sales\Domain\Events\PaymentsCompleted;
use App\Modules\Sales\Domain\ModulePlan;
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

    private const string BY_HAND = 'La institución lo matriculó.';

    private const string EXEMPT = 'La institución lo exoneró del pago.';

    public function __construct(private TenantContext $context, private CurrentPerson $person, private StudentDirectory $people, private CourseDirectory $courses, private CourseSeats $seats, private AuditTrail $audit, private Offers $offers, private Coupons $coupons, private Calendar $calendar, private Coverage $coverage, private Subscriptions $subscriptions, private WorkStore $works, private FileCatalog $files) {}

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
            $taught = array_intersect_key($product->courses, $this->courses->taught($student));
            if ($taught !== []) {
                throw ValidationException::withMessages(['course' => $isBundle ? 'Tú dictas «'.reset($taught).'», que está en este paquete: no puedes ser también su alumno.' : 'Tú dictas este curso: no puedes ser también su alumno.']);
            }
            $closed = $this->seats->closed(array_keys($product->courses));
            if ($closed !== []) {
                throw ValidationException::withMessages(['course' => reset($closed)]);
            }
            // Por módulos no se elige en cuántas: es su plan entero, o todo junto
            $parts = $product->plan !== null && $parts > 1 ? $product->maxParts : $parts;
            if ($parts > $product->maxParts) {
                throw ValidationException::withMessages(['parts' => 'Elige en cuántas cuotas.']);
            }
            $open = $this->openOrder($student, $product);
            if ($open !== null) {
                // Con algo ya pagado o avisado no se cambia de forma: las cuotas que debe siguen. Tampoco las que le puso la institución
                if ($open->by_hand || $this->plan($open)->whereIn('status', ['REVIEW', 'PAID'])->exists() || $this->isCharging($open) || ((int) $open->parts === $parts && ($coupon === '' || $open->coupon_code === mb_strtoupper($coupon)))) {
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

    /** @return array<string, mixed> lo que costaría, sin pedir nada; por módulos, también pago por pago */
    public function quote(string $id, bool $isBundle, string $coupon): array
    {
        return $this->context->elevate(function () use ($id, $isBundle, $coupon): array {
            $product = $this->offers->listed($id, $isBundle) ?? abort(404);
            $terms = $this->coupons->apply($product, 1, $coupon);
            if ($product->plan !== null) {
                $plan = $product->plan->less($terms->percent);

                return ['price' => Money::text($product->plan->total()), 'discount' => Money::text($product->plan->total() - $plan->total()), 'total' => Money::text($plan->total()), 'full' => Money::text($terms->total), 'start' => Money::text($plan->toStart($this->calendar->today())), 'calendar' => $plan->calendar($this->calendar->today())];
            }

            return ['price' => Money::text($product->price), 'discount' => Money::text($terms->discount), 'total' => Money::text($terms->total)];
        });
    }

    /**
     * Quien compró avisa que ya pagó. No abre nada: alguien de la institución lo confirma.
     *
     * @param  int  $parts  cuántas cuotas seguidas pagó en esa sola operación
     */
    public function report(string $id, string $method, string $reference, int $parts = 1, ?string $receipt = null): void
    {
        $this->own($id);
        if ($receipt !== null && $this->works->ownWork([$receipt], $this->person->id(), WorkStore::RECEIPT) === []) {
            throw ValidationException::withMessages(['receipt' => 'Sube el comprobante otra vez.']);
        }
        $this->context->elevate(fn () => DB::transaction(function () use ($id, $method, $reference, $parts, $receipt): void {
            $order = $this->leader($this->locked($id, ['PENDING', 'REVIEW']));
            $this->apart($order);
            $rest = $this->next($order, $parts);
            DB::table('sales_orders')->where('id', $order->id)->update(['status' => 'REVIEW', 'method' => $method, 'reference' => $reference, 'reason' => null, 'reported_at' => now(), ...($receipt === null ? [] : ['receipt_file_id' => $receipt])]);
            // El número de operación va en la primera: la misma operación no paga dos órdenes sueltas
            DB::table('sales_orders')->whereIn('id', array_column($rest, 'id'))->update(['status' => 'REVIEW', 'method' => $method, 'reference' => null, 'reason' => null, 'reported_at' => now(), 'paid_with' => $order->id]);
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
            if ($order->by_hand) {
                throw ValidationException::withMessages(['order' => 'Te matriculó tu institución. Para anular la compra, escríbele.']);
            }
            if ($this->plan($order)->whereIn('status', ['REVIEW', 'PAID'])->exists()) {
                throw ValidationException::withMessages(['order' => 'Ya avisaste o pagaste una cuota. Para anular la compra, escribe a tu institución.']);
            }
            $this->close($order, 'CANCELLED', null);
            $order->subscription_id !== null && $this->subscriptions->orderClosed((string) $order->subscription_id, wasPaid: false);
        }));
    }

    /**
     * Una venta que se cobró fuera de la plataforma: su primera cuota queda pagada y el alumno entra.
     *
     * @param  bool  $byModules  con el plan de pagos del curso, y no con ese monto
     * @param  int  $paid  cuántos de los primeros pagos cobró hoy
     */
    public function register(string $studentId, string $productId, bool $isBundle, string $amount, int $parts, string $method, ?string $reference, bool $byModules = false, int $paid = 1): string
    {
        return DB::transaction(function () use ($studentId, $productId, $isBundle, $amount, $parts, $method, $reference, $byModules, $paid): string {
            $this->lock();
            if ($this->people->only([$studentId]) === []) {
                throw ValidationException::withMessages(['student_id' => 'Elige a quien compra.']);
            }
            $product = $this->offers->any($productId, $isBundle) ?? throw ValidationException::withMessages(['product_id' => 'Elige qué compra.']);
            if (($taught = $this->onlyTeaches($studentId, $product->courses)) !== null) {
                throw ValidationException::withMessages(['student_id' => "Dicta «{$taught}»: no puede ser también su alumno."]);
            }
            $open = $this->openOrder($studentId, $product);
            if ($open !== null) {
                if ($this->plan($open)->where('status', 'PAID')->exists()) {
                    throw ValidationException::withMessages(['product_id' => 'Ya lo está pagando en cuotas. Confirma la cuota que sigue, o anula esa venta.']);
                }
                $this->notCharging($open);
                $this->close($open, 'CANCELLED', 'Se registró la venta en la institución.');
            }
            if ($byModules && $product->plan === null) {
                throw ValidationException::withMessages(['product_id' => 'Este curso no se vende por módulos.']);
            }
            $id = $this->create($studentId, $this->person->id(), $product, $byModules ? new Terms($product->price, $product->maxParts) : new Terms(Money::cents($amount), $parts), $byModules);
            $order = $this->locked($id, ['PENDING']);
            $this->payAll($order, $byModules ? $this->next($order, $paid) : [], $method, $reference, $this->person->id());
            $this->audit->note('sale.registered', 'sale', $id, ['name' => $product->title, 'student' => $studentId]);

            return $id;
        });
    }

    /**
     * La institución matriculó a mano en un curso que se vende por módulos: cada quien queda debiendo sus cuotas, lo tiene
     * pagado o no se le cobra. Quien ya lo tiene pagado de otra forma se queda como está.
     *
     * @param  list<string>  $studentIds
     * @param  string|null  $startsOn  si entran otro día, sus cuotas cuentan desde ese día
     */
    public function enterByHand(Product $product, array $studentIds, HandPay $pay, ?string $startsOn = null): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($product, $studentIds, $pay, $startsOn): void {
            $this->lock();
            $settled = array_fill_keys($this->settled($product->id, $studentIds), true);
            foreach ($studentIds as $student) {
                $this->enterOne($product, $student, $pay, isset($settled[$student]), $startsOn);
            }
        }));
    }

    private function enterOne(Product $product, string $student, HandPay $pay, bool $isSettled, ?string $startsOn): void
    {
        // Un paquete con este curso y su pago ya avisado: es esa compra la que falta confirmar
        $open = ($pay->charge === 'MODULES' ? $this->bundleInReview($student, $product->id) : null) ?? $this->openOrder($student, $product);
        $started = $open !== null && $this->plan($open)->where('status', 'PAID')->exists();
        // Ya lo tiene pagado, por su cuenta, por su empresa o con su plan; o vuelve y le faltan las mismas cuotas
        if (($isSettled && ! $started) || ($started && $pay->charge === 'MODULES')) {
            return;
        }
        $open === null || $this->notCharging($open);
        $noted = ['name' => $product->title, 'student' => $student];
        if ($pay->charge === 'MODULES') {
            if ($open !== null && ($open->kind !== 'NORMAL' || $open->status === 'REVIEW')) {
                // Ya lo había pedido: es esa misma compra, y desde hoy el curso espera su pago
                $this->plan($open)->update(['by_hand' => true]);
                DB::table('sales_order_items')->whereIn('order_id', $this->plan($open)->select('id'))->where('course_id', $product->id)->update(['enrolled' => true]);
                if ($open->kind !== 'NORMAL' && $startsOn !== null && $startsOn > $this->calendar->today()) {
                    foreach ($product->plan?->dates($startsOn) ?? [] as $i => $day) {
                        $this->plan($open)->where('part', $i + 1)->where('status', 'PENDING')->update(['due_on' => $day]);
                    }
                }
                $id = (string) $open->id;
            } else {
                $open === null || $this->close($open, 'CANCELLED', self::BY_HAND);
                $id = $this->create($student, $pay->alone ? $student : $this->person->id(), $product, new Terms($product->price, $product->maxParts), byHand: true, from: $startsOn);
            }
            // Quien entró con la clave ya quedó anotado al entrar
            $pay->alone || $this->audit->note('sale.by_modules', 'sale', $id, $noted);

            return;
        }
        /** @var list<stdClass> $rest */
        $rest = $started ? $this->plan($open)->whereIn('status', ['PENDING', 'REVIEW'])->orderBy('part')->lockForUpdate()->get()->all() : [];
        if ($pay->charge === 'PAID') {
            if ($rest === []) {
                $open === null || $this->close($open, 'CANCELLED', self::BY_HAND);
                $rest = [$this->locked($this->create($student, $this->person->id(), $product, new Terms($product->plan?->full() ?? $product->price), byHand: true), ['PENDING'])];
            }
            $this->payAll($rest[0], array_slice($rest, 1), (string) $pay->method, null, $this->person->id(), quiet: true);
            $this->audit->note('sale.registered', 'sale', (string) $rest[0]->id, $noted);

            return;
        }
        // Exonerado: lo que debía ya no se cobra, y con eso se abre
        $open === null || $this->close($open, 'CANCELLED', self::EXEMPT);
        $started && $this->completed($open);
        $this->audit->note('sale.exempted', 'course', $product->id, $noted);
    }

    private function bundleInReview(string $studentId, string $courseId): ?stdClass
    {
        return DB::table('sales_orders as o')->where('o.student_id', $studentId)->where('o.status', 'REVIEW')->whereNotNull('o.bundle_title')
            ->whereExists(fn (Builder $q) => $q->from('sales_order_items as i')->whereColumn('i.order_id', 'o.id')->where('i.course_id', $courseId))->orderBy('o.number')->first('o.*');
    }

    /** Salió del curso donde lo matricularon a mano sin haber pagado nada: ya no debe esas cuotas. */
    public function leftByHand(string $courseId, string $studentId): void
    {
        $this->context->elevate(fn (): array => $this->coverage->forgive($courseId, [$studentId], 'Se le dio de baja del curso.'));
    }

    /**
     * De esas personas, las que ya tienen pagado algo de ese curso: por su cuenta, por su empresa o con su plan.
     *
     * @param  list<string>  $studentIds
     * @return list<string>
     */
    private function settled(string $courseId, array $studentIds): array
    {
        /** @var list<string> */
        return DB::table('sales_orders as o')->join('sales_order_items as i', 'i.order_id', '=', 'o.id')->where('i.course_id', $courseId)->where('o.status', 'PAID')->whereIn('o.student_id', $studentIds)->select('o.student_id')
            ->union(DB::table('sales_company_seats as s')->join('sales_company_deals as d', 'd.id', '=', 's.deal_id')->where('s.course_id', $courseId)->where('d.status', '<>', 'ANNULLED')->whereNull('s.left_on')->whereIn('s.student_id', $studentIds)->select('s.student_id'))
            ->union(DB::table('sales_subscription_courses as c')->join('sales_subscriptions as s', 's.id', '=', 'c.subscription_id')->where('c.course_id', $courseId)->where('s.status', 'ACTIVE')->whereNull('c.replaced_on')->whereIn('s.student_id', $studentIds)->select('s.student_id'))
            ->pluck('student_id')->all();
    }

    /** Sin decir cómo pagó, vale lo que avisó quien compró. Lo que avisó junto, se confirma junto. */
    public function confirm(string $id, ?string $method, ?string $reference, int $parts = 1): void
    {
        DB::transaction(function () use ($id, $method, $reference, $parts): void {
            $order = $this->leader($this->locked($id, ['PENDING', 'REVIEW']));
            $how = $method ?? $order->method ?? throw ValidationException::withMessages(['method' => 'Elige cómo pagó.']);
            $this->payAll($order, $order->status === 'REVIEW' ? $this->together($order) : $this->next($order, $parts), $how, $method === null ? $order->reference : $reference, $this->person->id());
            $this->audit->note('sale.confirmed', 'sale', $order->id, ['name' => "N.º {$order->number}"]);
        });
    }

    /** El pago avisado no se encontró. La orden sigue abierta para que lo corrija. */
    public function reject(string $id, string $reason): void
    {
        DB::transaction(function () use ($id, $reason): void {
            $order = $this->leader($this->locked($id, ['REVIEW']));
            $this->apart($order);
            DB::table('sales_orders')->where('id', $order->id)->update(['status' => 'PENDING', 'reason' => $reason]);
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

    /** Otra fecha para una cuota. Las demás se quedan donde están. */
    public function move(string $id, string $dueOn, string $reason): void
    {
        DB::transaction(function () use ($id, $dueOn, $reason): void {
            $order = $this->part($this->locked($id, ['PENDING']));
            DB::table('sales_orders')->where('id', $id)->update(['due_on' => $dueOn, 'reminded_on' => null]);
            $day = implode('/', array_reverse(explode('-', $dueOn)));
            $this->audit->note('sale.part_moved', 'sale', $id, ['name' => "N.º {$order->number}", 'due' => $day, 'reason' => $reason]);
            $this->tell($order, 'MOVED', "Ahora vence el $day. Motivo: $reason");
        });
    }

    /**
     * Anula una sola cuota. Sin pagar, ya no se cobra y su módulo se abre. Pagada, se quita el pago y el módulo vuelve
     * a esperar, con el avance guardado. Para deshacer la compra entera está «annul».
     */
    public function dropPart(string $id, string $reason): void
    {
        DB::transaction(function () use ($id, $reason): void {
            $order = $this->part($this->locked($id, ['PENDING', 'REVIEW', 'PAID']));
            if ((int) $order->part === 1) {
                throw ValidationException::withMessages(['order' => 'Es el primer pago: para quitarlo, anula la compra entera en «Ventas y pagos».']);
            }
            if ($order->status === 'PAID' && $order->method === 'ONLINE') {
                throw ValidationException::withMessages(['order' => 'Se pagó en línea: el dinero ya está en la cuenta con la que cobras. Si lo devuelves, anula la compra entera en «Ventas y pagos».']);
            }
            $this->apart($order);
            DB::table('sales_orders')->where('id', $id)->update($order->status === 'PAID'
                ? ['status' => 'PENDING', 'method' => null, 'reference' => null, 'paid_at' => null, 'confirmed_by' => null, 'paid_with' => null, 'reason' => $reason]
                : ['status' => 'CANCELLED', 'closed_at' => now(), 'paid_with' => null, 'reason' => $reason]);
            $this->audit->note($order->status === 'PAID' ? 'sale.part_unpaid' : 'sale.part_dropped', 'sale', $id, ['name' => "N.º {$order->number}", 'reason' => $reason]);
            $this->tell($order, $order->status === 'PAID' ? 'UNPAID' : 'FORGIVEN', $reason);
            $this->completed($order);
        });
    }

    /** La institución le recuerda una cuota. Una vez por día. */
    public function remind(string $id): void
    {
        $order = $this->part(DB::table('sales_orders')->where('id', $id)->where('status', 'PENDING')->first() ?? abort(404));
        $title = $order->bundle_title ?? implode(', ', DB::table('sales_order_items')->where('order_id', $id)->orderBy('title')->pluck('title')->all());
        /** @var list<string> $opens */
        $opens = DB::table('sales_order_modules')->where('order_id', $id)->orderBy('title')->pluck('title')->all();
        DB::table('sales_orders')->where('id', $id)->update(['reminded_on' => $this->calendar->today()]);
        event(new InstallmentDue($id, (string) $order->student_id, $title, (int) $order->part, (int) $order->parts, (string) $order->due_on, $order->due_on < $this->calendar->today(), ModulePlan::name($order->kind, $order->part, $order->parts), (string) $order->total, $opens, $order->due_on === $this->calendar->today(), byHand: true));
    }

    /** @return array{student_id: string, number: int, total: string, title: string, course_id: string|null, plan: bool} una orden suya que falta pagar, con las que paga junto */
    public function payable(string $id, int $parts = 1): array
    {
        $this->own($id);
        $order = DB::table('sales_orders')->where('id', $id)->where('status', 'PENDING')->first() ?? throw ValidationException::withMessages(['order' => 'Esta orden ya no se puede pagar. Mira en tus compras cómo quedó.']);
        $items = DB::table('sales_order_items')->where('order_id', $id)->orderBy('title')->pluck('title', 'course_id');

        return ['student_id' => (string) $order->student_id, 'number' => (int) $order->number, 'total' => Money::text(array_sum(array_map(fn (stdClass $o): int => Money::cents((string) $o->total), [$order, ...$this->next($order, $parts)]))), 'title' => (string) ($order->bundle_title ?? $items->implode(', ')), 'course_id' => $order->bundle_title === null ? ((string) $items->keys()->first() ?: null) : null, 'plan' => $order->subscription_id !== null];
    }

    /** Aparta la orden para cobrarla en línea: nadie más la paga ni la anula mientras tanto. */
    public function hold(string $id): void
    {
        $this->locked($id, ['PENDING']);
    }

    /** La pasarela cobró. Si mientras tanto la orden se cerró, la institución tiene que saber que hay dinero por devolver. */
    public function paidOnline(string $id, string $chargeId, int $parts = 1): void
    {
        $this->lock();
        $order = DB::table('sales_orders')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
        $isOpen = in_array($order->status, ['PENDING', 'REVIEW'], true);
        // Lo que se cobró junto: si alguna ya se había cerrado, sobra dinero y la institución lo tiene que saber
        $rest = $parts < 2 ? collect() : $this->plan($order)->where('part', '>', $order->part)->where('part', '<', $order->part + $parts)->orderBy('part')->get();
        $open = $rest->whereIn('status', ['PENDING', 'REVIEW']);
        foreach ($rest->whereNotIn('status', ['PENDING', 'REVIEW']) as $closed) {
            $this->tell($closed, 'EXTRA', $chargeId);
        }
        if ($isOpen) {
            // El dinero ya entró: si dicta el curso no puede entrar a él, y la institución tiene que saberlo
            $isStaff = $this->onlyTeaches((string) $order->student_id, $this->coursesOf($order)) !== null;
            $this->payAll($order, array_values($open->all()), 'ONLINE', $chargeId, null, quiet: $isStaff);
            $isStaff && $this->tell($order, 'EXTRA', $chargeId);
        } else {
            foreach ($open as $o) {
                $this->pay($o, 'ONLINE', null, null);
            }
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
            // Lo que se avisó junto se confirma junto: sale una sola vez
            ->when($status === 'REVIEW', fn (Builder $q) => $q->whereNull('paid_with'))
            ->when($search !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereIn('student_id', array_column($this->people->search($search, limit: 200), 'id'))
                ->orWhereRaw('lower(reference) = lower(?)', [$search])->orWhereRaw('number::text = ?', [ltrim($search, '#0')])))
            // Lo que espera, de lo más antiguo a lo más nuevo; lo que vence, por su fecha
            ->when($status === 'REVIEW', fn (Builder $q) => $q->orderBy('reported_at'))->when($status === 'PENDING', fn (Builder $q) => $q->orderByRaw('due_on nulls last'))
            ->orderByDesc('number')->paginate(25);
        // Lo que pagó cada quien y lo que pagaron las empresas
        $paid = DB::table('sales_orders')->where('status', 'PAID')->select(['total', 'paid_at'])->unionAll(DB::table('sales_company_dues')->where('status', 'PAID')->select(['total', 'paid_at']));
        $month = DB::query()->fromSub($paid, 'p')->where('paid_at', '>', now()->subDays(30))->selectRaw('coalesce(sum(total), 0)::numeric(12,2)::text as total, count(*) as count')->first();

        // Una compra en cuotas que nunca empezó a pagarse no es deuda
        $late = DB::table('sales_orders as o')->where('o.status', 'PENDING')->where('o.due_on', '<', $this->calendar->today())
            ->where(fn (Builder $w) => $w->where('o.by_hand', true)->orWhereExists(fn (Builder $q) => $q->from('sales_orders as p')->whereColumn('p.plan_id', 'o.plan_id')->where('p.status', 'PAID')))
            ->selectRaw('coalesce(sum(o.total), 0)::numeric(12,2)::text as total, count(distinct o.student_id) as count')->first();

        return [
            'data' => $this->shown(array_values($page->items()), names: true),
            'waiting' => DB::table('sales_orders')->where('status', 'REVIEW')->whereNull('paid_with')->count(),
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

    /**
     * Varias cuotas de una sola operación. El número va en la primera.
     *
     * @param  list<stdClass>  $rest
     */
    private function payAll(stdClass $order, array $rest, string $method, ?string $reference, ?string $by, bool $quiet = false): void
    {
        $this->pay($order, $method, $reference, $by, $rest, $quiet);
        foreach ($rest as $next) {
            DB::table('sales_orders')->where('id', $next->id)->update(['paid_with' => $order->id]);
            $this->pay($next, $method, null, $by, quiet: true);
        }
    }

    /** Las que avisó junto con otra se ven y se confirman desde la primera. */
    private function leader(stdClass $order): stdClass
    {
        return $order->status === 'REVIEW' && $order->paid_with !== null ? $this->locked((string) $order->paid_with, ['REVIEW']) : $order;
    }

    /** @return list<stdClass> las que se avisaron junto con esta */
    private function together(stdClass $order): array
    {
        return array_values(DB::table('sales_orders')->where('paid_with', $order->id)->where('status', 'REVIEW')->orderBy('part')->lockForUpdate()->get()->all());
    }

    /** Suelta las que se avisaron junto con esta: vuelven a estar por pagar. */
    private function apart(stdClass $order): void
    {
        DB::table('sales_orders')->where('paid_with', $order->id)->where('status', 'REVIEW')->update(['status' => 'PENDING', 'method' => null, 'paid_with' => null]);
    }

    /** @return list<stdClass> las siguientes por pagar de la misma compra, para completar tantas cuotas */
    private function next(stdClass $order, int $parts): array
    {
        if ($parts < 2) {
            return [];
        }
        $rest = $order->plan_id === null ? [] : $this->plan($order)->where('status', 'PENDING')->where('part', '>', $order->part)->orderBy('part')->limit($parts - 1)->get()->all();
        if (count($rest) < $parts - 1) {
            throw ValidationException::withMessages(['parts' => 'No quedan tantas cuotas por pagar.']);
        }

        return array_values($rest);
    }

    /** Una cuota de una compra que ya empezó a pagarse, o de quien matricularon a mano. */
    private function part(stdClass $order): stdClass
    {
        if ($order->plan_id === null || (! $order->by_hand && ! $this->plan($order)->where('status', 'PAID')->exists())) {
            throw ValidationException::withMessages(['order' => 'No es una cuota por cobrar: búscala en «Ventas y pagos».']);
        }

        return $order;
    }

    /** Si ya no falta ninguna, su certificado puede estar esperándolo. */
    private function completed(stdClass $order): void
    {
        if ($order->plan_id !== null && $order->paid_certificate && ! $this->plan($order)->whereIn('status', ['PENDING', 'REVIEW'])->exists()) {
            foreach (DB::table('sales_order_items')->where('order_id', $order->id)->whereNotNull('course_id')->pluck('course_id') as $course) {
                event(new PaymentsCompleted((string) $course, (string) $order->student_id));
            }
        }
    }

    /**
     * @param  string|null  $by  quién lo confirmó; nadie, si se pagó en línea
     * @param  list<stdClass>  $rest  las que se pagaron con la misma operación, para decirlo en un solo aviso
     */
    private function pay(stdClass $order, string $method, ?string $reference, ?string $by, array $rest = [], bool $quiet = false): void
    {
        if ($by !== null && ($taught = $this->onlyTeaches((string) $order->student_id, $this->coursesOf($order))) !== null) {
            throw ValidationException::withMessages(['order' => "Quien compró dicta «{$taught}» y no puede ser también su alumno. Quítalo de quienes lo dictan, o anula la compra."]);
        }
        try {
            // En su propio punto de retorno: si el número está repetido, lo demás de la transacción sigue en pie
            DB::transaction(fn () => DB::table('sales_orders')->where('id', $order->id)->update(['status' => 'PAID', 'method' => $method, 'reference' => $reference, 'reason' => null, 'paid_at' => now(), 'confirmed_by' => $by]));
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['reference' => 'Ese número de operación ya pagó otra orden.']);
        }
        foreach (DB::table('sales_order_items')->where('order_id', $order->id)->whereNotNull('course_id')->get(['id', 'course_id']) as $item) {
            $entered = $this->seats->enroll((string) $item->course_id, [$order->student_id], 'sale') > 0;
            // Si debía cuotas por haberlo matriculado a mano, con esto quedan cubiertas y su sitio pasa a depender de esta compra
            if ($this->coverage->forgive((string) $item->course_id, [(string) $order->student_id], Coverage::COVERED) !== [] || $entered) {
                DB::table('sales_order_items')->where('id', $item->id)->update(['enrolled' => true]);
            }
        }
        $order->subscription_id !== null && $this->subscriptions->paid((string) $order->subscription_id);
        $this->completed($order);
        $quiet || $this->tell($order, 'PAID', online: $by === null, more: count($rest));
    }

    /** Una orden, o una por cuota: la primera se paga hoy y las demás, cada mes. */
    private function create(string $studentId, string $by, Product $product, Terms $terms, bool $byModules = true, bool $byHand = false, ?string $from = null): string
    {
        $sold = $product->plan;
        $modules = $byModules && $terms->parts > 1 ? $sold?->less($terms->percent) : null;
        $dates = $modules?->dates(max($this->calendar->today(), (string) $from));
        $tenant = $this->context->tenantId();
        $number = $this->lastNumber();
        $plan = $terms->parts > 1 ? (string) Str::uuid() : null;
        $ids = [];
        foreach ($modules->amounts ?? Money::split($terms->total, $terms->parts) as $i => $amount) {
            if ($amount < count($product->courses)) {
                throw ValidationException::withMessages(['amount' => 'El monto es muy pequeño para repartirlo.', 'parts' => 'El monto es muy pequeño para tantas cuotas.']);
            }
            $ids[] = $id = (string) Str::uuid();
            DB::table('sales_orders')->insert([
                'id' => $id, 'tenant_id' => $tenant, 'number' => $number + $i + 1, 'student_id' => $studentId, 'total' => Money::text($amount), 'created_by' => $by,
                'bundle_id' => $product->isBundle ? $product->id : null, 'bundle_title' => $product->isBundle ? $product->title : null,
                'coupon_id' => $terms->couponId, 'coupon_code' => $terms->couponCode, 'discount' => Money::text($i === 0 ? $terms->discount : 0),
                'plan_id' => $plan, 'part' => $i + 1, 'parts' => $terms->parts, 'due_on' => $plan === null ? null : ($dates[$i] ?? $this->calendar->inMonths($i)),
                // Lo que se vendió queda copiado aquí: cambiar la oferta no lo toca
                'kind' => $modules === null ? 'NORMAL' : ($i === 0 ? 'INITIAL' : 'MODULE'), 'in_order' => $byModules && $sold !== null && $sold->inOrder, 'opens_unpaid' => $modules !== null && $modules->opensUnpaid, 'paid_certificate' => $modules !== null && $modules->paidCertificate, 'may_advance' => $modules === null || $modules->mayAdvance, 'by_hand' => $byHand,
            ]);
            $opens = $modules->opens[$i] ?? [];
            DB::table('sales_order_modules')->insert(array_map(fn (string $section, string $title): array => ['tenant_id' => $tenant, 'order_id' => $id, 'section_id' => $section, 'title' => $title], array_keys($opens), array_values($opens)));
            $prices = Money::split($amount, count($product->courses));
            foreach (array_keys($product->courses) as $n => $course) {
                DB::table('sales_order_items')->insert(['tenant_id' => $tenant, 'order_id' => $id, 'course_id' => $course, 'title' => $product->courses[$course], 'price' => Money::text($prices[$n]), 'enrolled' => $byHand]);
            }
        }

        return $ids[0];
    }

    /** @return array<string, string> */
    private function coursesOf(stdClass $order): array
    {
        /** @var array<string, string> */
        return DB::table('sales_order_items')->where('order_id', $order->id)->whereNotNull('course_id')->pluck('title', 'course_id')->all();
    }

    /**
     * El nombre del primero de esos cursos que dicta y donde no está como alumno: pagarlo no lo haría entrar.
     *
     * @param  array<string, string>  $courses
     */
    private function onlyTeaches(string $studentId, array $courses): ?string
    {
        return $this->context->elevate(fn (): ?string => array_values(array_intersect_key($courses, $this->courses->taught($studentId)))[0] ?? null);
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

    /** Esa orden es de quien pregunta. */
    public function own(string $id): void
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

    /** @param 'REVIEW'|'PAID'|'REJECTED'|'CANCELLED'|'REFUNDED'|'EXTRA'|'MOVED'|'FORGIVEN'|'UNPAID' $to */
    private function tell(stdClass $order, string $to, ?string $reason = null, bool $online = false, int $more = 0): void
    {
        $title = $order->bundle_title ?? implode(', ', DB::table('sales_order_items')->where('order_id', $order->id)->orderBy('title')->pluck('title')->all());
        // Al entrar o al anular importa la compra, no la cuota
        $named = $order->parts > 1 && ! in_array($to, ['CANCELLED', 'REFUNDED'], true) && ($to !== 'PAID' || $order->part > 1);
        $title = match (true) {
            in_array($to, ['MOVED', 'FORGIVEN', 'UNPAID'], true) => ModulePlan::name($order->kind, $order->part, $order->parts)." de «{$title}»",
            $named && $order->kind === 'NORMAL' => "$title (cuota {$order->part} de {$order->parts})",
            $named => "$title (".preg_replace('/^(el|la) /', '', ModulePlan::name($order->kind, $order->part, $order->parts)).($more > 0 ? " y $more más" : '').')',
            default => $title,
        };
        DB::afterCommit(fn () => event(new OrderMoved($order->id, $order->student_id, $to, $title, $order->number, $reason, $order->subscription_id !== null && $order->due_on !== null ? 2 : $order->part, $online, $order->subscription_id !== null)));
    }

    /**
     * @param  list<stdClass>  $rows
     * @return list<array<string, mixed>>
     */
    private function shown(array $rows, bool $names = false): array
    {
        $items = DB::table('sales_order_items')->whereIn('order_id', array_column($rows, 'id'))->orderBy('title')->get(['order_id', 'course_id', 'title', 'price'])->groupBy('order_id');
        $opens = DB::table('sales_order_modules')->whereIn('order_id', array_column($rows, 'id'))->orderBy('title')->get(['order_id', 'title'])->groupBy('order_id');
        // Las que se avisaron o pagaron junto con cada una
        $with = DB::table('sales_orders')->whereIn('paid_with', array_column($rows, 'id'))->get(['paid_with', 'total', 'status'])->groupBy('paid_with');
        $people = $names ? $this->people->describe(array_values(array_unique(array_column($rows, 'student_id')))) : [];

        $today = $this->calendar->today();
        $charging = DB::table('online_payments')->whereIn('order_id', array_column($rows, 'id'))->where('status', 'SENT')->pluck('order_id')->flip();
        // Con qué cuenta se cobró: ahí se busca un pago o se devuelve el dinero. Pudo cambiar después
        $keys = $names ? DB::table('online_payments')->whereIn('order_id', array_filter([...array_column($rows, 'id'), ...array_column($rows, 'paid_with')]))->whereIn('status', ['SENT', 'PAID'])->pluck('public_key', 'order_id') : collect();

        return array_map(function (stdClass $o) use ($items, $people, $names, $today, $charging, $opens, $with, $keys): array {
            $key = $keys[$o->id] ?? $keys[$o->paid_with ?? ''] ?? null;
            $p = $people[$o->student_id] ?? null;

            return [
                'id' => $o->id, 'number' => $o->number, 'total' => $o->total, 'status' => $o->status, 'method' => $o->method, 'reference' => $o->reference, 'receipt' => $this->receipt($o, $names), 'reason' => $o->reason, 'at' => $o->created_at, 'paid_at' => $o->paid_at,
                'bundle' => $o->bundle_title, 'coupon' => $o->coupon_code, 'discount' => $o->discount, 'plan_id' => $o->plan_id, 'subscription_id' => $o->subscription_id, 'part' => $o->part, 'parts' => $o->parts, 'due_on' => $o->due_on, 'late' => $o->status === 'PENDING' && $o->due_on !== null && $o->due_on < $today,
                'kind' => $o->kind, 'by_hand' => $o->by_hand, 'opens' => array_values(($opens->get($o->id) ?? collect())->pluck('title')->all()), 'paid_with' => $o->paid_with,
                'together' => ($rest = $with->get($o->id)?->where('status', $o->status)) === null || $rest->isEmpty() ? null : ['parts' => $rest->count() + 1, 'total' => Money::text(Money::cents((string) $o->total) + $rest->sum(fn (stdClass $r): int => Money::cents((string) $r->total)))],
                'checking' => $o->status === 'PENDING' && $charging->has($o->id),
                'items' => array_map(fn (stdClass $i): array => ['course_id' => $i->course_id, 'title' => $i->title, 'price' => $i->price], array_values(($items->get($o->id) ?? collect())->all())),
                ...($names ? ['gateway' => $key === null ? null : (str_starts_with((string) $key, 'MP-') ? 'MERCADOPAGO' : 'CULQI'), 'who' => $p === null ? '' : "{$p['first_name']} {$p['last_name']}"] : []),
            ];
        }, $rows);
    }

    /** @return array{name: string, status: string, url: string|null}|null el comprobante que adjuntó; el enlace, cuando el antivirus ya lo revisó */
    private function receipt(stdClass $order, bool $staff): ?array
    {
        if (($order->receipt_file_id ?? null) === null) {
            return null;
        }
        $file = $this->context->elevate(fn (): ?array => $this->files->describe([$order->receipt_file_id])[$order->receipt_file_id] ?? null);

        return $file === null ? null : ['name' => $staff ? $file['name'] : 'Tu comprobante', 'status' => $file['status'], 'url' => $file['status'] === 'CLEAN' ? $this->files->viewLink($order->receipt_file_id, $this->person->id()) : null];
    }
}
