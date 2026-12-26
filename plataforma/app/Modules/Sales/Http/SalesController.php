<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Sales\Application\Coupons;
use App\Modules\Sales\Application\Offers;
use App\Modules\Sales\Application\Orders;
use App\Modules\Sales\Application\Takings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Lo que hace la institución que vende. */
final readonly class SalesController
{
    private const array METHODS = ['YAPE', 'PLIN', 'TRANSFER', 'DEPOSIT', 'CASH', 'CARD'];

    private const array PRICE = ['required', 'numeric', 'decimal:0,2', 'between:1,99999'];

    private const array TEXTS = ['method.*' => 'Elige cómo pagó.', 'reference.*' => 'Admite hasta 40 letras y números.', 'reason.*' => 'Escribe el motivo, en hasta 300 letras.', 'amount.*' => 'Escribe el monto en números, por ejemplo 120.50.',
        'price.*' => 'Escribe el precio en números, por ejemplo 120.50.', 'instructions.*' => 'Escribe a dónde se paga, en hasta 1000 letras.', 'student_id.*' => 'Elige a quien compra.', 'product_id.*' => 'Elige qué compra.', 'parts.*' => 'De 1 a 12 cuotas.', 'free.*' => 'De 0 a 3 secciones.', 'title.*' => 'Escribe un nombre, en hasta 120 letras.', 'summary.*' => 'Admite hasta 500 letras.', 'courses.*' => 'Elige al menos dos cursos.',
        'code.*' => 'De 3 a 20 letras y números, sin espacios.', 'percent.*' => 'De 1 a 90.', 'max_uses.*' => 'Escribe cuántas veces se puede usar.', 'starts_on.*' => 'Elige desde qué día.', 'ends_on.*' => 'Elige hasta qué día, después del primero.', 'overdue.*' => 'Elige qué pasa.'];

    private const array PARTS = ['nullable', 'integer', 'between:1,12'];

    public function __construct(private Orders $orders, private Offers $offers, private Coupons $coupons) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['status' => ['nullable', Rule::in(['REVIEW', 'PENDING', 'PAID', 'CANCELLED'])], 'q' => ['nullable', 'string', 'max:100'], 'page' => ['nullable', 'integer', 'between:1,100000']]);

        return new JsonResponse($this->orders->page($request->string('status')->value() ?: 'REVIEW', $request->string('q')->squish()->value()));
    }

    public function summary(Request $request, Takings $takings): JsonResponse
    {
        $request->validate(['days' => ['required', 'integer', 'in:7,30,90,180']]);

        return new JsonResponse(['data' => $takings->show($request->integer('days'))]);
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['student_id' => ['required', 'uuid'], 'product_id' => ['required', 'uuid'], 'bundle' => ['required', 'boolean'], 'parts' => self::PARTS, 'amount' => self::PRICE, 'method' => ['required', Rule::in(self::METHODS)], 'reference' => ['nullable', 'string', 'max:40']], self::TEXTS);
        $id = $this->orders->register($request->string('student_id')->value(), $request->string('product_id')->value(), $request->boolean('bundle'), $request->string('amount')->value(), $request->integer('parts', 1) ?: 1, $request->string('method')->value(), self::reference($request));

        return new JsonResponse(['data' => $this->orders->find($id)], 201);
    }

    public function confirm(Request $request, string $order): JsonResponse
    {
        $request->validate(['method' => ['nullable', Rule::in(self::METHODS)], 'reference' => ['nullable', 'string', 'max:40']], self::TEXTS);
        $this->orders->confirm($order, $request->string('method')->value() ?: null, self::reference($request));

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
        $request->validate(['price' => self::PRICE, 'parts' => self::PARTS, 'listed' => ['required', 'boolean'], 'free' => ['nullable', 'integer', 'between:0,3'], 'featured' => ['boolean']], self::TEXTS);
        $this->offers->save($course, $request->string('price')->value(), $request->integer('parts', 1) ?: 1, $request->boolean('listed'), $request->integer('free'), $request->boolean('featured'));

        return $this->offers();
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
        $request->validate(['title' => ['required', 'string', 'max:120'], 'summary' => ['nullable', 'string', 'max:500'], 'price' => self::PRICE, 'parts' => self::PARTS, 'listed' => ['required', 'boolean'],
            'courses' => ['required', 'array', 'list', 'between:2,30'], 'courses.*' => ['uuid', 'distinct']], self::TEXTS);
        /** @var list<string> $courses */
        $courses = $request->input('courses');
        $this->offers->saveBundle($bundle, ['title' => $request->string('title')->squish()->value(), 'summary' => $request->string('summary')->trim()->value() ?: null, 'price' => $request->string('price')->value(), 'max_parts' => $request->integer('parts', 1) ?: 1, 'listed' => $request->boolean('listed')], $courses);

        return $this->offers();
    }

    public function coupons(): JsonResponse
    {
        return new JsonResponse(['data' => $this->coupons->all()]);
    }

    public function coupon(Request $request, ?string $coupon = null): JsonResponse
    {
        $request->merge(['code' => mb_strtoupper($request->string('code')->trim()->value())]);
        $request->validate(['code' => ['required', 'regex:/^[A-Z0-9]{3,20}$/D'], 'percent' => ['required', 'integer', 'between:1,90'], 'course_id' => ['nullable', 'uuid', Rule::in(array_column($this->offers->all()['data'], 'id'))], 'max_uses' => ['required', 'integer', 'between:1,100000'],
            'starts_on' => ['required', 'date_format:Y-m-d'], 'ends_on' => ['required', 'date_format:Y-m-d', 'after_or_equal:starts_on'], 'active' => ['required', 'boolean']], self::TEXTS);
        $this->coupons->save($coupon, ['code' => $request->string('code')->value(), 'percent_off' => $request->integer('percent'), 'course_id' => $request->string('course_id')->value() ?: null, 'max_uses' => $request->integer('max_uses'),
            'starts_on' => $request->string('starts_on')->value(), 'ends_on' => $request->string('ends_on')->value(), 'is_active' => $request->boolean('active')]);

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
}
