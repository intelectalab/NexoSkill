<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Sales\Application\Offers;
use App\Modules\Sales\Application\Orders;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Lo que hace la institución que vende. */
final readonly class SalesController
{
    private const array METHODS = ['YAPE', 'PLIN', 'TRANSFER', 'DEPOSIT', 'CASH', 'CARD'];

    private const array PRICE = ['required', 'numeric', 'decimal:0,2', 'between:1,99999'];

    private const array TEXTS = ['method.*' => 'Elige cómo pagó.', 'reference.*' => 'Admite hasta 40 letras y números.', 'reason.*' => 'Escribe el motivo, en hasta 300 letras.', 'amount.*' => 'Escribe el monto en números, por ejemplo 120.50.',
        'price.*' => 'Escribe el precio en números, por ejemplo 120.50.', 'instructions.*' => 'Escribe a dónde se paga, en hasta 1000 letras.', 'student_id.*' => 'Elige a quien compra.', 'course_id.*' => 'Elige un curso.'];

    public function __construct(private Orders $orders, private Offers $offers) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['status' => ['nullable', Rule::in(['REVIEW', 'PENDING', 'PAID', 'CANCELLED'])], 'q' => ['nullable', 'string', 'max:100'], 'page' => ['nullable', 'integer', 'between:1,100000']]);

        return new JsonResponse($this->orders->page($request->string('status')->value() ?: 'REVIEW', $request->string('q')->squish()->value()));
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['student_id' => ['required', 'uuid'], 'course_id' => ['required', 'uuid'], 'amount' => self::PRICE, 'method' => ['required', Rule::in(self::METHODS)], 'reference' => ['nullable', 'string', 'max:40']], self::TEXTS);
        $id = $this->orders->register($request->string('student_id')->value(), $request->string('course_id')->value(), $request->string('amount')->value(), $request->string('method')->value(), self::reference($request));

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
        return new JsonResponse(['data' => $this->offers->all(), 'instructions' => $this->offers->instructions()]);
    }

    public function price(Request $request, string $course): JsonResponse
    {
        $request->validate(['price' => self::PRICE, 'listed' => ['required', 'boolean']], self::TEXTS);
        $this->offers->save($course, $request->string('price')->value(), $request->boolean('listed'));

        return $this->offers();
    }

    public function explain(Request $request): JsonResponse
    {
        $request->validate(['instructions' => ['required', 'string', 'max:1000']], self::TEXTS);
        $this->offers->explain($request->string('instructions')->trim()->value());

        return $this->offers();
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
