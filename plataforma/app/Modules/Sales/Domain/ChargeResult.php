<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain;

/** Qué pasó al cobrar. */
final readonly class ChargeResult
{
    /**
     * PAID: se cobró. CHALLENGE: el banco quiere comprobar quién paga; no se cobró. FAILED: no se cobró.
     * UNKNOWN: se cortó la respuesta y puede haberse cobrado; hay que preguntar después.
     *
     * @param  'PAID'|'CHALLENGE'|'FAILED'|'UNKNOWN'  $status
     */
    public function __construct(public string $status, public ?string $chargeId = null, public ?string $message = null) {}
}
