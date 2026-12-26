<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

/** Un curso nuevo que empieza desde otro. Cada módulo copia lo suyo, en la misma transacción. */
final readonly class CourseCopied
{
    public function __construct(public string $from, public string $to) {}
}
