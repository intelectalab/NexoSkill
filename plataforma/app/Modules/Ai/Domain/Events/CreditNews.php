<?php

declare(strict_types=1);

namespace App\Modules\Ai\Domain\Events;

/** Algo de los créditos de IA que la administración de la institución tiene que saber. */
final readonly class CreditNews
{
    /**
     * @param  string  $key  lo que lo hace único: llega una vez
     * @param  'INFO'|'WARNING'  $severity
     */
    public function __construct(public string $title, public string $body, public string $key, public string $severity = 'INFO') {}
}
