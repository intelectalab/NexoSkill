<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Sales\Domain\ChargeResult;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

/** Lo que llega del formulario de la pasarela, y lo que se le contesta. Igual para una orden que para un mes. */
final readonly class ChargeRequest
{
    private const array CHALLENGE = ['eci', 'xid', 'cavv', 'protocolVersion', 'directoryServerTransactionId'];

    public function __construct(private CurrentPerson $person) {}

    /** @return array{sourceId: string, email: string, deviceId: string|null, challenge: array<string, string>} */
    public static function source(Request $request, string $mode): array
    {
        $request->validate([
            'source' => ['required', 'string', "regex:/^(tkn|ype)_{$mode}_[A-Za-z0-9]{10,40}\$/D"], 'email' => ['required', 'email', 'min:5', 'max:50'], 'device' => ['nullable', 'string', 'max:100'],
            'challenge' => ['nullable', 'array:'.implode(',', self::CHALLENGE)], 'challenge.*' => ['nullable', 'string', 'max:200'],
        ], ['source.*' => 'El formulario de pago no respondió bien. Ábrelo otra vez.', 'email.*' => 'Escribe un correo de hasta 50 letras.', 'device.*' => 'El formulario de pago no respondió bien. Ábrelo otra vez.', 'challenge.*' => 'Tu banco no respondió bien. Intenta otra vez.']);
        /** @var array<string, string> $challenge */
        $challenge = array_filter((array) $request->input('challenge', []), fn (mixed $v): bool => is_string($v) && $v !== '');

        return ['sourceId' => $request->string('source')->value(), 'email' => $request->string('email')->value(), 'deviceId' => $request->string('device')->value() ?: null, 'challenge' => $challenge];
    }

    public static function result(ChargeResult $result): JsonResponse
    {
        return new JsonResponse(['data' => ['status' => $result->status, 'message' => $result->message]]);
    }

    /**
     * Que nadie pruebe tarjetas robadas. Con la comprobación del banco, un pago son dos intentos.
     * Aquí y no en la ruta: allí el límite corre antes de saber quién es, y sería uno solo para todos.
     */
    public function notTooOften(): void
    {
        foreach ([[6, 60], [20, 3600]] as [$times, $seconds]) {
            $key = "charges|$seconds|{$this->person->id()}";
            if (RateLimiter::tooManyAttempts($key, $times)) {
                throw new HttpResponseException(new JsonResponse(['code' => 'TOO_MANY', 'message' => 'Hiciste muchos intentos seguidos. Espera un rato y vuelve a probar.'], 429, ['Retry-After' => RateLimiter::availableIn($key)]));
            }
            RateLimiter::hit($key, $seconds);
        }
    }
}
