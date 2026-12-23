<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain;

/** Una pasarela de pago. Otra se agrega con otra clase; el resto de ventas no se toca. */
interface OnlineGateway
{
    /** Si la pasarela acepta esa llave privada. */
    public function accepts(string $secret): bool;

    public function charge(string $secret, Charge $charge): ChargeResult;

    /**
     * Busca un cobro del que no llegó la respuesta.
     *
     * @return string|null su número en la pasarela, o null si no se cobró
     *
     * @throws GatewayUnavailable si no se pudo preguntar
     */
    public function find(string $secret, Charge $charge): ?string;
}
