<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseModules;
use App\Modules\Sales\Application\Coupons;
use App\Modules\Sales\Application\ModuleOffers;
use App\Modules\Sales\Application\Offers;
use App\Modules\Sales\Application\OrderList;
use App\Modules\Sales\Application\Orders;
use App\Modules\Sales\Application\PayMethods;
use App\Modules\Sales\Application\RaisePrices;
use App\Modules\Sales\Application\Receivables;
use App\Modules\Sales\Application\Takings;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Lo que hace la institución que vende. */
final readonly class SalesController
{
    private const array TEXTS = ['method.*' => 'Elige cómo pagó.', 'reference.*' => 'Admite hasta 40 letras y números.', 'reason.*' => 'Escribe el motivo, en hasta 300 letras.', 'amount.*' => 'Escribe el monto en números, por ejemplo 120.50.',
        'price.*' => 'Escribe el precio en números, por ejemplo 120.50.', 'instructions.*' => 'Escribe a dónde se paga, en hasta 1000 letras.', 'student_id.*' => 'Elige a quien compra.', 'product_id.*' => 'Elige qué compra.', 'parts.*' => 'De 1 a 12 cuotas.', 'initial.*' => 'Escribe el pago inicial en números, por ejemplo 100.', 'amounts.*' => 'Escribe cuánto es cada cuota, en números. Admite de 1 a 11.', 'first_part_on.*' => 'Elige qué día se paga la primera cuota.', 'due_day.*' => 'Elige un día del 1 al 31.', 'every.*' => 'Escribe un número del 1 al 31.', 'every_unit.*' => 'Elige días, semanas o meses.', 'due_by.*' => 'Elige qué habilita la siguiente cuota.', 'full_discount.*' => 'De 0 a 90.', 'opens.*' => 'Elige qué pago abre cada módulo.', 'paid.*' => 'Elige cuántos pagos cobraste.', 'due_on.*' => 'Elige un día desde hoy.', 'free.*' => 'De 0 a 3 secciones.', 'title.*' => 'Escribe un nombre, en hasta 120 letras.', 'summary.*' => 'Admite hasta 500 letras.', 'courses.*' => 'Elige al menos dos cursos.',
        'code.*' => 'De 3 a 20 letras y números, sin espacios.', 'percent.*' => 'De 1 a 90.', 'max_uses.*' => 'Escribe cuántas veces se puede usar.', 'starts_on.*' => 'Elige desde qué día.', 'ends_on.*' => 'Elige hasta qué día, después del primero.', 'overdue.*' => 'Elige qué pasa.'];

    private const array PARTS = ['nullable', 'integer', 'between:1,12'];

    public function __construct(private Orders $orders, private Offers $offers, private Coupons $coupons) {}

    public function index(Request $request, OrderList $list): JsonResponse
    {
        return new JsonResponse($list->page($request));
    }

    public function filters(OrderList $list): JsonResponse
    {
        return new JsonResponse(['data' => $list->options()]);
    }

    public function sheet(Request $request, OrderList $list): BinaryFileResponse
    {
        return $list->sheet($request);
    }

    public function summary(Request $request, Takings $takings): JsonResponse
    {
        $request->validate(['days' => ['required', 'integer', 'in:7,30,90,180']]);

        return new JsonResponse(['data' => $takings->show($request->integer('days'))]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['student_id' => ['required', 'uuid'], 'product_id' => ['required', 'uuid'], 'bundle' => ['required', 'boolean'], 'modules' => ['nullable', 'boolean'], 'paid' => self::PARTS, 'parts' => self::PARTS, 'amount' => ['exclude_if:modules,true,1', ...self::amounts()], 'method' => ['required', Rule::in(PayMethods::all())], 'reference' => ['nullable', 'string', 'max:40']], self::TEXTS);
        $id = $this->orders->register($request->string('student_id')->value(), $request->string('product_id')->value(), $request->boolean('bundle'), $request->string('amount')->value(), $request->integer('parts', 1) ?: 1, $request->string('method')->value(), self::reference($request), $request->boolean('modules'), $request->integer('paid', 1) ?: 1);

        return new JsonResponse(['data' => $this->orders->find($id)], 201);
    }

    public function confirm(Request $request, string $order): JsonResponse
    {
        $request->validate(['parts' => self::PARTS, 'method' => ['nullable', Rule::in(PayMethods::all())], 'reference' => ['nullable', 'string', 'max:40']], self::TEXTS);
        $this->orders->confirm($order, $request->string('method')->value() ?: null, self::reference($request), $request->integer('parts', 1) ?: 1);

        return $this->show($order);
    }

    public function reject(Request $request, string $order): JsonResponse
    {
        $this->orders->reject($order, self::reason($request));

        return $this->show($order);
    }

    public function annul(Request $request, string $order): JsonResponse
    {
        $this->orders->annul($order, self::reason($request));

        return $this->show($order);
    }

    public function offers(): JsonResponse
    {
        return new JsonResponse($this->offers->all());
    }

    /** El precio de un solo curso, también antes de publicarlo. */
    public function offer(string $course): JsonResponse
    {
        return new JsonResponse(['data' => $this->offers->one($course)]);
    }

    public function price(Request $request, string $course): JsonResponse
    {
        $request->validate(['price' => self::amounts(), 'parts' => self::PARTS, 'listed' => ['required', 'boolean'], 'free' => ['nullable', 'integer', 'between:0,3'], 'public' => ['boolean'], 'featured' => ['boolean']], self::TEXTS);
        $this->offers->save($course, $request->string('price')->value(), $request->integer('parts', 1) ?: 1, $request->boolean('listed'), $request->integer('free'),
            $request->has('public') ? $request->boolean('public') : null, $request->has('featured') ? $request->boolean('featured') : null);

        return $this->offers();
    }

    /** Vender un curso por módulos: un pago para empezar, cuotas, y qué abre cada pago. */
    public function modules(Request $request, string $course, ModuleOffers $modules, CourseModules $sections, CourseDirectory $courses): JsonResponse
    {
        $request->validate(['initial' => self::amounts(), 'amounts' => ['required', 'array', 'list', 'between:1,11'], 'amounts.*' => self::amounts(), 'first_part' => ['required', Rule::in(['SAME_DAY', 'NEXT_MONTH', 'DATE'])], 'first_part_on' => ['nullable', 'required_if:first_part,DATE', 'date_format:Y-m-d'],
            'due_day' => ['nullable', 'integer', 'between:1,31'], 'every' => ['integer', 'between:1,31'], 'every_unit' => [Rule::in(['DAY', 'WEEK', 'MONTH'])], 'may_advance' => ['boolean'], 'due_by' => [Rule::in(['DATE', 'DONE', 'FIRST'])], 'samples' => ['array', 'list', 'max:200'], 'samples.*' => ['uuid'], 'full_discount' => ['required', 'integer', 'between:0,90'], 'sells_to' => ['required', Rule::in(['ALL', 'PEOPLE', 'COMPANIES'])], 'in_order' => ['required', 'boolean'], 'opens_unpaid' => ['required', 'boolean'], 'paid_certificate' => ['required', 'boolean'],
            'initial_opens_first' => ['required', 'boolean'], 'opens' => ['nullable', 'array', 'max:200'], 'opens.*' => ['nullable', 'integer', 'between:0,11'], 'listed' => ['required', 'boolean'], 'create' => ['boolean'], 'undo' => ['array', 'list', 'max:50'], 'undo.*' => ['uuid'], 'preview' => ['boolean']], self::TEXTS);
        $title = $this->offers->one($course)['title'];
        /** @var non-empty-list<int|float|string> $amounts */
        $amounts = $request->input('amounts');
        /** @var array<string, int|string|null>|null $opens */
        $opens = $request->input('opens');
        /** @var 'SAME_DAY'|'NEXT_MONTH'|'DATE' $first */
        $first = $request->string('first_part')->value();
        /** @var 'DAY'|'WEEK'|'MONTH' $unit */
        $unit = $request->string('every_unit')->value() ?: 'MONTH';
        /** @var 'DATE'|'DONE'|'FIRST' $by */
        $by = $request->string('due_by')->value() ?: 'DATE';
        // Solo se deshacen los módulos que creó esta misma sesión
        $key = "modules_created.$course";
        /** @var list<string> $mine */
        $mine = $request->session()->get($key, []);
        $undo = array_values(array_intersect($mine, $request->array('undo')));
        $save = fn (): array => $modules->save($course, (string) $title, [
            'initial' => $request->string('initial')->value(), 'parts' => array_map(strval(...), $amounts), 'first_part' => $first, 'first_part_on' => $first === 'DATE' ? $request->string('first_part_on')->value() : null, 'due_day' => $unit === 'MONTH' && $request->filled('due_day') ? $request->integer('due_day') : null,
            'every' => $request->integer('every', 1), 'every_unit' => $unit, 'may_advance' => $request->boolean('may_advance', true), 'due_by' => $by, 'free' => array_values(array_map(strval(...), $request->array('samples'))),
            'full_discount' => $request->integer('full_discount'), 'sells_to' => $request->string('sells_to')->value(), 'in_order' => $request->boolean('in_order'), 'opens_unpaid' => $request->boolean('opens_unpaid'), 'paid_certificate' => $request->boolean('paid_certificate'),
            'initial_opens_first' => $request->boolean('initial_opens_first'), 'modules' => $opens === null ? null : array_map(fn (int|string|null $p): ?int => $p === null ? null : (int) $p, $opens), 'listed' => $request->boolean('listed'),
        ], $sections, $request->boolean('create'), $undo);
        if ($request->boolean('preview')) {
            return $this->previewed($request, $course, $save);
        }
        ['created' => $created, 'kept' => $kept] = $save();
        // Un módulo que esperaba a que un pago lo abriera ya puede aparecer
        $courses->recheck($course);
        $request->session()->put($key, [...array_diff($mine, $undo), ...$created]);

        return new JsonResponse(['data' => $this->offers->one($course), 'created' => $created, 'kept' => count($kept)]);
    }

    /**
     * Cómo quedaría: se hace igual que al guardar y se deshace. Los módulos de «created» no llegan a existir.
     *
     * @param  Closure(): array{created: list<string>, kept: list<string>}  $save
     */
    private function previewed(Request $request, string $course, Closure $save): JsonResponse
    {
        $request->attributes->set('preview', true);
        DB::beginTransaction();
        try {
            $created = $save()['created'];

            return new JsonResponse(['data' => $this->offers->one($course), 'created' => $created]);
        } finally {
            DB::rollBack();
        }
    }

    public function receivables(Request $request, Receivables $receivables): JsonResponse
    {
        return new JsonResponse($receivables->page($request));
    }

    public function receivablesSheet(Request $request, Receivables $receivables): BinaryFileResponse
    {
        return $receivables->sheet($request);
    }

    public function collect(Request $request, string $due, Receivables $receivables): Response
    {
        $request->validate(['method' => ['nullable', Rule::in(PayMethods::all())], 'reference' => ['nullable', 'string', 'max:40']], self::TEXTS);
        $receivables->pay($due, $request->string('method')->value() ?: throw ValidationException::withMessages(['method' => 'Elige cómo pagó.']), self::reference($request));

        return new Response(status: 204);
    }

    public function remind(string $due, Receivables $receivables): Response
    {
        $receivables->remind($due);

        return new Response(status: 204);
    }

    public function move(Request $request, string $due, Receivables $receivables): Response
    {
        $request->validate(['due_on' => ['required', 'date_format:Y-m-d', 'after_or_equal:yesterday', 'before:+3 years']], self::TEXTS);
        $receivables->move($due, $request->string('due_on')->value(), self::reason($request));

        return new Response(status: 204);
    }

    public function drop(Request $request, string $due, Receivables $receivables): Response
    {
        $receivables->drop($due, self::reason($request));

        return new Response(status: 204);
    }

    public function explain(Request $request): JsonResponse
    {
        $request->validate(['instructions' => ['required', 'string', 'max:1000']], self::TEXTS);
        $this->offers->explain($request->string('instructions')->trim()->value());

        return $this->offers();
    }

    public function onOverdue(Request $request): JsonResponse
    {
        $request->validate(['overdue' => ['required', Rule::in(['NO_CUT', 'KEEP_DONE', 'CLOSE_COURSE'])]], self::TEXTS);
        $this->offers->onOverdue($request->string('overdue')->value());

        return $this->offers();
    }

    public function bundle(Request $request, ?string $bundle = null): JsonResponse
    {
        $request->validate(['title' => ['required', 'string', 'max:120'], 'summary' => ['nullable', 'string', 'max:500'], 'price' => self::amounts(), 'parts' => self::PARTS, 'listed' => ['required', 'boolean'],
            'courses' => ['present', 'array', 'list', 'max:100'], 'courses.*' => ['uuid', 'distinct'], 'categories' => ['nullable', 'array', 'list', 'max:30'], 'categories.*' => ['uuid', 'distinct']], self::TEXTS);
        /** @var list<string> $courses */
        $courses = $request->input('courses');
        $this->offers->saveBundle($bundle, ['title' => $request->string('title')->squish()->value(), 'summary' => $request->string('summary')->trim()->value() ?: null, 'price' => $request->string('price')->value(), 'max_parts' => $request->integer('parts', 1) ?: 1, 'listed' => $request->boolean('listed')], $courses, array_values($request->array('categories')));

        return $this->offers();
    }

    public function coupons(): JsonResponse
    {
        return new JsonResponse(['data' => $this->coupons->all()]);
    }

    public function coupon(Request $request, ?string $coupon = null): JsonResponse
    {
        $request->merge(['code' => mb_strtoupper($request->string('code')->trim()->value())]);
        $request->validate(['code' => ['required', 'regex:/^[A-Z0-9]{3,20}$/D'], 'percent' => ['required', 'integer', 'between:1,90'], 'courses' => ['nullable', 'array', 'list', 'min:1', 'max:200'], 'courses.*' => ['uuid', 'distinct', Rule::in(array_column($this->offers->all()['data'], 'id'))], 'max_uses' => ['required', 'integer', 'between:1,100000'],
            'starts_on' => ['required', 'date_format:Y-m-d'], 'ends_on' => ['required', 'date_format:Y-m-d', 'after_or_equal:starts_on'], 'active' => ['required', 'boolean']], self::TEXTS);
        $this->coupons->save($coupon, ['code' => $request->string('code')->value(), 'percent_off' => $request->integer('percent'), 'max_uses' => $request->integer('max_uses'),
            'starts_on' => $request->string('starts_on')->value(), 'ends_on' => $request->string('ends_on')->value(), 'is_active' => $request->boolean('active')], $request->input('courses') === null ? null : array_values($request->array('courses')));

        return $this->coupons();
    }

    private function show(string $order): JsonResponse
    {
        return new JsonResponse(['data' => $this->orders->find($order)]);
    }

    private static function reference(Request $request): ?string
    {
        return $request->string('reference')->squish()->value() ?: null;
    }

    private static function reason(Request $request): string
    {
        $request->validate(['reason' => ['required', 'string', 'max:300']], self::TEXTS);

        return $request->string('reason')->squish()->value();
    }

    /** Varios precios a la vez. Sin `apply`, solo dice cómo quedarían. */
    public function raise(Request $request, RaisePrices $prices): JsonResponse
    {
        $request->validate(['percent' => ['required', 'numeric', 'between:-90,500', 'not_in:0'], 'round' => ['required', 'integer', 'in:0,100,1000,10000,100000'], 'apply' => ['required', 'boolean'],
            'courses' => ['present', 'array', 'list', 'max:200'], 'courses.*' => ['uuid', 'distinct'], 'categories' => ['present', 'array', 'list', 'max:50'], 'categories.*' => ['uuid', 'distinct']],
            ['percent.*' => 'Escribe cuánto suben, de -90 a 500. Con un menos, bajan.']);
        /** @var list<string> $courses */
        $courses = $request->input('courses');
        /** @var list<string> $categories */
        $categories = $request->input('categories');
        $wanted = [$courses, $categories, $request->float('percent'), $request->integer('round')];

        return new JsonResponse(['data' => $request->boolean('apply') ? ['changed' => $prices->apply(...$wanted)] : $prices->preview(...$wanted)]);
    }

    /** @return list<string> lo que puede costar algo, según la moneda */
    public static function amounts(): array
    {
        return ['required', 'numeric', 'decimal:0,2', 'between:1,'.LocalMoney::currency()->most()];
    }
}
