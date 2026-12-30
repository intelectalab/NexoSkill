<?php

declare(strict_types=1);

namespace App\Modules\Sales\Infrastructure;

use App\Modules\Sales\Domain\Charge;
use App\Modules\Sales\Domain\ChargeResult;
use App\Modules\Sales\Domain\GatewayUnavailable;
use App\Modules\Sales\Domain\RedirectGateway;
use App\Shared\Money\Currency;
use Closure;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Mercado Pago, Checkout Pro. Cada institución usa su propia cuenta, en la moneda de su país. No hace falta que avise: al volver, y
 * cada cinco minutos, se le pregunta por nuestro número de cobro.
 */
final readonly class MercadoPago implements RedirectGateway
{
    /** La moneda con la que cobra una cuenta de cada país. */
    private const array SITES = ['MLA' => 'ARS', 'MLB' => 'BRL', 'MLC' => 'CLP', 'MCO' => 'COP', 'MLM' => 'MXN', 'MPE' => 'PEN', 'MLU' => 'UYU'];

    public function account(string $secret): ?array
    {
        $me = $this->ask(fn (PendingRequest $http): Response => $http->get('/users/me'), $secret);
        if (in_array($me->status(), [400, 401, 403], true)) {
            return null;
        }
        $id = $me->json('id');
        if (! $me->successful() || ! is_scalar($id)) {
            throw new GatewayUnavailable("Mercado Pago respondió {$me->status()}.");
        }
        // Los topes son de cada país y cambian: se leen, no se escriben aquí
        $ways = $this->ask(fn (PendingRequest $http): Response => $http->get('/v1/payment_methods'), $secret);
        $cards = array_filter((array) $ways->json(), fn (mixed $w): bool => is_array($w) && ($w['payment_type_id'] ?? '') === 'credit_card' && ($w['status'] ?? 'active') === 'active');
        if ($cards === []) {
            throw new GatewayUnavailable("Mercado Pago no dijo con qué se puede pagar ({$ways->status()}).");
        }
        $most = array_filter(array_map(fn (array $w): float => (float) ($w['max_allowed_amount'] ?? 0), $cards));

        return ['id' => (string) $id, 'currency' => self::SITES[$me->json('site_id')] ?? '', 'least' => (string) min(array_map(fn (array $w): float => (float) ($w['min_allowed_amount'] ?? 0), $cards)),
            'most' => (string) ($most === [] ? 999999999 : max($most)), 'live' => ! str_starts_with($secret, 'TEST-')];
    }

    public function begin(string $secret, Charge $charge, string $currency, string $back, int $minutes): string
    {
        $response = $this->ask(fn (PendingRequest $http): Response => $http->post('/checkout/preferences', [
            'items' => [['id' => $charge->id, 'title' => Str::limit($charge->description, 200), 'quantity' => 1, 'unit_price' => self::amount($charge, $currency), 'currency_id' => $currency]],
            'payer' => array_filter(['email' => $charge->email, 'name' => $charge->firstName, 'surname' => $charge->lastName]),
            'external_reference' => $charge->id,
            // Aprobado o rechazado, nunca «en revisión», y sin efectivo: un pago que entra días después abriría un curso ya cancelado
            'binary_mode' => true, 'payment_methods' => ['excluded_payment_types' => [['id' => 'ticket'], ['id' => 'atm']]],
            'back_urls' => ['success' => $back, 'failure' => $back, 'pending' => $back], ...(str_starts_with($back, 'https://') ? ['auto_return' => 'approved'] : []),
            'expires' => true, 'expiration_date_to' => now()->addMinutes($minutes)->format('Y-m-d\TH:i:s.vP'),
        ]), $secret);
        $url = $response->json(str_starts_with($secret, 'TEST-') ? 'sandbox_init_point' : 'init_point');
        if (! $response->successful() || ! is_string($url) || ! str_starts_with($url, 'https://')) {
            Log::warning('Mercado Pago no preparó un cobro', ['status' => $response->status(), 'error' => $response->json('error'), 'payment' => $charge->id]);
            throw new GatewayUnavailable("Mercado Pago respondió {$response->status()}.");
        }

        return $url;
    }

    public function look(string $secret, Charge $charge, string $currency): ChargeResult
    {
        $response = $this->ask(fn (PendingRequest $http): Response => $http->get('/v1/payments/search', ['external_reference' => $charge->id, 'sort' => 'date_created', 'criteria' => 'desc', 'limit' => 50]), $secret);
        $found = $response->json('results');
        if (! $response->successful() || ! is_array($found)) {
            throw new GatewayUnavailable("Mercado Pago respondió {$response->status()}.");
        }
        $ours = array_filter($found, fn (mixed $p): bool => is_array($p) && ($p['external_reference'] ?? null) === $charge->id);
        foreach ($ours as $p) {
            if (($p['status'] ?? '') === 'approved') {
                // El importe y la moneda tienen que ser los que se pidieron
                if (($p['currency_id'] ?? '') !== $currency || abs((float) ($p['transaction_amount'] ?? 0) - self::amount($charge, $currency)) > 0.01) {
                    throw new GatewayUnavailable('Mercado Pago tiene ese cobro con otro importe: '.(is_scalar($p['id'] ?? null) ? $p['id'] : '?'));
                }

                return new ChargeResult('PAID', (string) $p['id']);
            }
        }

        // Rechazado no es el final: en la misma página puede probar con otra tarjeta hasta que venza
        return new ChargeResult('UNKNOWN', message: array_filter($ours, fn (array $p): bool => ($p['status'] ?? '') === 'rejected') === [] ? null : 'Tu tarjeta no fue aceptada y no se cobró nada. Prueba con otra.');
    }

    private static function amount(Charge $charge, string $currency): float
    {
        return round($charge->cents / 100, Currency::tryFrom($currency)?->decimals() ?? 2);
    }

    /** @param Closure(PendingRequest): Response $request */
    private function ask(Closure $request, string $secret): Response
    {
        try {
            return $request(Http::baseUrl(config()->string('services.mercadopago.url'))->withToken($secret)->acceptJson()->asJson()->connectTimeout(5)->timeout(20));
        } catch (ConnectionException $e) {
            throw new GatewayUnavailable('Mercado Pago no responde.', previous: $e);
        }
    }
}
