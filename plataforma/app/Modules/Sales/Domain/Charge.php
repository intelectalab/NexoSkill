<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain;

/** Un cobro que se le pide a la pasarela. El monto lo pone el servidor, nunca el navegador. */
final readonly class Charge
{
    /**
     * @param  string  $id  el nuestro: con él se encuentra el cobro si se pierde la respuesta
     * @param  string  $sourceId  lo que dio el formulario de la pasarela en lugar de la tarjeta
     * @param  array<string, string>  $challenge  la respuesta del banco cuando pidió comprobar quién paga
     */
    public function __construct(public string $id, public int $cents, public string $email, public string $sourceId, public string $description, public string $firstName = '', public string $lastName = '', public ?string $deviceId = null, public array $challenge = []) {}
}
