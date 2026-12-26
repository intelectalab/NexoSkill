<?php

declare(strict_types=1);

namespace App\Modules\Billing\Domain\Events;

/** Algo del plan que la administración de la institución tiene que saber. */
final readonly class PlanNews
{
    /**
     * @param  string  $key  lo que lo hace único: se repite cada hora y llega una vez
     * @param  'INFO'|'WARNING'|'URGENT'  $severity
     */
    public function __construct(public string $title, public string $body, public string $key, public string $severity = 'INFO') {}
}
