<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain;

/** Una pasarela donde se paga en su propia página y después se vuelve. Aquí no se escribe ninguna tarjeta. */
interface RedirectGateway
{
    /**
     * @return array{id: string, currency: string, least: string, most: string, live: bool}|null de quién es la cuenta y cuánto admite por cobro. Null: no acepta esa llave
     *
     * @throws GatewayUnavailable
     */
    public function account(string $secret): ?array;

    /**
     * Prepara el cobro y dice a dónde ir a pagarlo.
     *
     * @param  string  $back  a dónde vuelve después
     * @param  int  $minutes  después ya no se puede pagar
     *
     * @throws GatewayUnavailable
     */
    public function begin(string $secret, Charge $charge, string $currency, string $back, int $minutes): string;

    /**
     * Cómo terminó un cobro.
     *
     * @throws GatewayUnavailable
     */
    public function look(string $secret, Charge $charge, string $currency): ChargeResult;
}
