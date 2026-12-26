<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Sales\Application\OnlinePayments;
use App\Modules\Sales\Domain\ChargeResult;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

/** Pagar en línea, y conectar la cuenta que cobra. La tarjeta nunca llega aquí: la recibe la pasarela. */
final readonly class OnlineController
{
    private const array CHALLENGE = ['eci', 'xid', 'cavv', 'protocolVersion', 'directoryServerTransactionId'];

    public function __construct(private OnlinePayments $online, private CurrentPerson $person, private ChildClassrooms $classrooms) {}

    public function form(Request $request, string $order): JsonResponse
    {
        $this->notAChild();

        return new JsonResponse(['data' => $this->online->form($order, self::parts($request))]);
    }

    public function pay(Request $request, string $order): JsonResponse
    {
        $this->notAChild();
        $this->notTooOften();

        return self::result($this->online->pay($order, ...self::source($request, 'live'), parts: self::parts($request)));
    }

    public function show(): JsonResponse
    {
        return new JsonResponse(['data' => $this->online->connection()]);
    }

    public function connect(Request $request): JsonResponse
    {
        $request->merge(['public_key' => $request->string('public_key')->trim()->value(), 'secret_key' => $request->string('secret_key')->trim()->value()]);
        $request->validate(['public_key' => ['required', 'regex:/^pk_(test|live)_[A-Za-z0-9]{10,80}$/D'], 'secret_key' => ['required', 'regex:/^sk_(test|live)_[A-Za-z0-9]{10,80}$/D']],
            ['public_key.*' => 'Empieza con pk_live_ o pk_test_. Cópiala completa.', 'secret_key.*' => 'Empieza con sk_live_ o sk_test_. Cópiala completa.']);
        $this->notTooOften();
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
        $this->notTooOften();

        return self::result($this->online->test(...self::source($request, 'test')));
    }

    /** Cuántas cuotas seguidas paga de una vez. */
    private static function parts(Request $request): int
    {
        $request->validate(['parts' => ['nullable', 'integer', 'between:1,12']], ['parts.*' => 'Elige cuántas cuotas pagas.']);

        return $request->integer('parts', 1) ?: 1;
    }

    /** @return array{sourceId: string, email: string, deviceId: string|null, challenge: array<string, string>} */
    private static function source(Request $request, string $mode): array
    {
        $request->validate([
            'source' => ['required', 'string', "regex:/^(tkn|ype)_{$mode}_[A-Za-z0-9]{10,40}\$/D"], 'email' => ['required', 'email', 'min:5', 'max:50'], 'device' => ['nullable', 'string', 'max:100'],
            'challenge' => ['nullable', 'array:'.implode(',', self::CHALLENGE)], 'challenge.*' => ['nullable', 'string', 'max:200'],
        ], ['source.*' => 'El formulario de pago no respondió bien. Ábrelo otra vez.', 'email.*' => 'Escribe un correo de hasta 50 letras.', 'device.*' => 'El formulario de pago no respondió bien. Ábrelo otra vez.', 'challenge.*' => 'Tu banco no respondió bien. Intenta otra vez.']);
        /** @var array<string, string> $challenge */
        $challenge = array_filter((array) $request->input('challenge', []), fn (mixed $v): bool => is_string($v) && $v !== '');

        return ['sourceId' => $request->string('source')->value(), 'email' => $request->string('email')->value(), 'deviceId' => $request->string('device')->value() ?: null, 'challenge' => $challenge];
    }

    private static function result(ChargeResult $result): JsonResponse
    {
        return new JsonResponse(['data' => ['status' => $result->status, 'message' => $result->message]]);
    }

    /**
     * Que nadie pruebe tarjetas robadas. Con la comprobación del banco, un pago son dos intentos.
     * Aquí y no en la ruta: allí el límite corre antes de saber quién es, y sería uno solo para todos.
     */
    private function notTooOften(): void
    {
        foreach ([[6, 60], [20, 3600]] as [$times, $seconds]) {
            $key = "charges|$seconds|{$this->person->id()}";
            if (RateLimiter::tooManyAttempts($key, $times)) {
                throw new HttpResponseException(new JsonResponse(['code' => 'TOO_MANY', 'message' => 'Hiciste muchos intentos seguidos. Espera un rato y vuelve a probar.'], 429, ['Retry-After' => RateLimiter::availableIn($key)]));
            }
            RateLimiter::hit($key, $seconds);
        }
    }

    private function notAChild(): void
    {
        abort_if($this->classrooms->isKeptFromPrices($this->person->id()), 404);
    }
}
