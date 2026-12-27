<?php

declare(strict_types=1);

namespace App\Modules\Ai\Domain\Events;

/** Una institución pidió un paquete: el equipo de NexoSkill confirma su pago. */
final readonly class CreditsOrdered
{
    public function __construct(public string $tenantId, public string $purchaseId) {}
}
