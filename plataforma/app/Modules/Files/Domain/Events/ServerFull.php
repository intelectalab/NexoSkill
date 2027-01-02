<?php

declare(strict_types=1);

namespace App\Modules\Files\Domain\Events;

/** A una institución no se le pudo guardar un archivo por culpa del servidor, no de su plan. */
final readonly class ServerFull
{
    /** @param int|null $gb el techo por institución que alcanzó; nulo: el disco se quedó sin lugar */
    public function __construct(public string $tenantId, public ?int $gb) {}
}
