<?php

declare(strict_types=1);

namespace App\Modules\Sales\Infrastructure;

use App\Modules\Sales\Domain\Charge;
use App\Modules\Sales\Domain\ChargeResult;
use App\Modules\Sales\Domain\GatewayUnavailable;
use App\Modules\Sales\Domain\OnlineGateway;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Culqi, API v2. Un cargo responde en el momento: 201 cobrado, 200 falta la comprobación del banco, 4xx no se cobró.
 * No hace falta que Culqi avise después: si la respuesta se pierde, se le pregunta.
 */
final readonly class Culqi implements OnlineGateway
{
    public function accepts(string $secret): bool
    {
        $response = $this->ask($secret, ['limit' => 1]);
        if ($response->status() === 401 || $response->status() === 403) {
            return false;
        }

        return $response->successful() ? true : throw new GatewayUnavailable("Culqi respondió {$response->status()}.");
    }

    public function charge(string $secret, Charge $charge): ChargeResult
    {
        $person = array_filter(['first_name' => mb_substr($charge->firstName, 0, 50), 'last_name' => mb_substr($charge->lastName, 0, 50)], fn (string $v): bool => mb_strlen($v) > 1);
        try {
            // Nunca se reintenta solo: podría cobrar dos veces
            $response = $this->http($secret)->timeout(40)->post('/v2/charges', [
                'amount' => $charge->cents, 'currency_code' => 'PEN', 'capture' => true, 'email' => $charge->email, 'source_id' => $charge->sourceId,
                'description' => Str::limit($charge->description, 77), 'metadata' => ['payment' => $charge->id],
                'antifraud_details' => [...$person, 'country_code' => 'PE', ...($charge->deviceId === null ? [] : ['device_finger_print_id' => $charge->deviceId])],
                ...($charge->challenge === [] ? [] : ['authentication_3DS' => $charge->challenge]),
            ]);
        } catch (ConnectionException $e) {
            report($e);

            return new ChargeResult('UNKNOWN');
        }

        return $this->read($response, $charge);
    }

    public function find(string $secret, Charge $charge): ?string
    {
        $response = $this->ask($secret, ['email' => $charge->email, 'amount' => $charge->cents, 'limit' => 100]);
        $charges = $response->status() === 200 ? $response->json('data') : null;
        if (! is_array($charges)) {
            throw new GatewayUnavailable("Culqi respondió {$response->status()}.");
        }
        foreach ($charges as $found) {
            $ours = data_get($found, 'metadata.payment') === $charge->id || data_get($found, 'source.id') === $charge->sourceId;
            $id = data_get($found, 'id');
            // En la lista también salen los que el banco negó
            if (! $ours || ! is_string($id) || data_get($found, 'outcome.code') === 'card_declined' || data_get($found, 'outcome.decline_code') !== null) {
                continue;
            }
            // Ni cobrado ni negado con claridad: mejor seguir esperando que abrir un curso o cobrar otra vez
            if (data_get($found, 'outcome.type') !== 'venta_exitosa' && ! in_array(data_get($found, 'outcome.code'), ['AUT0000', 'succesfull_charge'], true)) {
                throw new GatewayUnavailable("Culqi no dice cómo terminó el cargo $id.");
            }

            return $id;
        }

        return null;
    }

    private function read(Response $response, Charge $charge): ChargeResult
    {
        $status = $response->status();
        $id = $response->json('id');
        if ($status === 201 && is_string($id) && $response->json('amount') === $charge->cents) {
            return new ChargeResult('PAID', $id);
        }
        if ($status === 200 && $response->json('action_code') === 'REVIEW') {
            return new ChargeResult('CHALLENGE');
        }
        $message = $response->json('user_message');
        $said = is_string($message) && trim($message) !== '' ? Str::limit(trim($message), 290) : null;
        if ($status === 402) {
            return new ChargeResult('FAILED', message: $said ?? 'Tu banco no aceptó el pago. Prueba con otra tarjeta o con Yape.');
        }
        // Lo que sigue lo tiene que ver alguien. Sin el cuerpo entero: trae datos de quien paga
        Log::warning('Culqi no aceptó un cobro', ['status' => $status, 'type' => $response->json('type'), 'code' => $response->json('code'), 'param' => $response->json('param'), 'payment' => $charge->id]);
        if ($status === 401 || $status === 403) {
            return new ChargeResult('FAILED', message: 'El pago en línea no está funcionando. No se cobró nada: avísale a tu institución.');
        }

        return $status >= 400 && $status < 500 ? new ChargeResult('FAILED', message: $said ?? 'No se pudo hacer el pago y no se cobró nada. Intenta otra vez.') : new ChargeResult('UNKNOWN');
    }

    /** @param array<string, int|string> $filters */
    private function ask(string $secret, array $filters): Response
    {
        try {
            return $this->http($secret)->timeout(15)->get('/v2/charges', $filters);
        } catch (ConnectionException $e) {
            throw new GatewayUnavailable('Culqi no responde.', previous: $e);
        }
    }

    private function http(string $secret): PendingRequest
    {
        return Http::baseUrl(config()->string('services.culqi.url'))->withToken($secret)->acceptJson()->asJson()->connectTimeout(5);
    }
}
