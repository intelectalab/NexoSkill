<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Sales\Application\OnlinePayments;
use App\Modules\Sales\Application\Orders;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Pagar en línea, y conectar la cuenta que cobra. La tarjeta nunca llega aquí: la recibe la pasarela. */
final readonly class OnlineController
{
    public function __construct(private OnlinePayments $online, private ChargeRequest $charge, private CurrentPerson $person, private ChildClassrooms $classrooms) {}

    public function form(Request $request, string $order): JsonResponse
    {
        $this->notAChild();

        return new JsonResponse(['data' => $this->online->form($order, self::parts($request))]);
    }

    public function pay(Request $request, string $order): JsonResponse
    {
        $this->notAChild();
        $this->charge->notTooOften();

        return ChargeRequest::result($this->online->pay($order, ...ChargeRequest::source($request, 'live'), parts: self::parts($request)));
    }

    /** A la página de Mercado Pago. */
    public function leave(Request $request, string $order): JsonResponse
    {
        $this->notAChild();
        $this->charge->notTooOften();

        return new JsonResponse(['data' => ['url' => $this->online->leave($order, self::parts($request))]]);
    }

    /** Volvió: cómo quedó su pago. */
    public function back(string $order, Orders $orders): JsonResponse
    {
        $this->notAChild();
        $orders->own($order);

        return ChargeRequest::result($this->online->back('order_id', $order));
    }

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->online->connection()]);
    }

    public function connect(Request $request): JsonResponse
    {
        $request->validate(['provider' => ['nullable', 'in:CULQI,MERCADOPAGO']]);
        if ($request->string('provider')->value() === OnlinePayments::REDIRECTS) {
            $request->merge(['secret_key' => $request->string('secret_key')->trim()->value()]);
            $request->validate(['secret_key' => ['required', 'regex:/^(APP_USR|TEST)-[A-Za-z0-9_-]{20,200}$/D']], ['secret_key.*' => 'Empieza con APP_USR- o, si es de prueba, con TEST-. Cópiala completa.']);
            $this->charge->notTooOften();
            $this->online->connectAway($request->string('secret_key')->value());

            return $this->show();
        }
        $request->merge(['public_key' => $request->string('public_key')->trim()->value(), 'secret_key' => $request->string('secret_key')->trim()->value()]);
        $request->validate(['public_key' => ['required', 'regex:/^pk_(test|live)_[A-Za-z0-9]{10,80}$/D'], 'secret_key' => ['required', 'regex:/^sk_(test|live)_[A-Za-z0-9]{10,80}$/D']],
            ['public_key.*' => 'Empieza con pk_live_ o pk_test_. Cópiala completa.', 'secret_key.*' => 'Empieza con sk_live_ o sk_test_. Cópiala completa.']);
        $this->charge->notTooOften();
        $this->online->connect($request->string('public_key')->value(), $request->string('secret_key')->value());

        return $this->show();
    }

    public function disconnect(): JsonResponse
    {
        $this->online->disconnect();

        return $this->show();
    }

    public function test(Request $request): JsonResponse
    {
        $this->charge->notTooOften();

        return ChargeRequest::result($this->online->test(...ChargeRequest::source($request, 'test')));
    }

    /** Cuántas cuotas seguidas paga de una vez. */
    private static function parts(Request $request): int
    {
        $request->validate(['parts' => ['nullable', 'integer', 'between:1,12']], ['parts.*' => 'Elige cuántas cuotas pagas.']);

        return $request->integer('parts', 1) ?: 1;
    }

    private function notAChild(): void
    {
        abort_if($this->classrooms->isKeptFromPrices($this->person->id()), 404);
    }
}
