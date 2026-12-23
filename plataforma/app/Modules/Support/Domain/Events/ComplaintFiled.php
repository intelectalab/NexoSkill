<?php

declare(strict_types=1);

namespace App\Modules\Support\Domain\Events;

/** Llegó una hoja al Libro de Reclamaciones de la institución. */
final readonly class ComplaintFiled
{
    public function __construct(public string $code, public string $dueOn) {}
}
