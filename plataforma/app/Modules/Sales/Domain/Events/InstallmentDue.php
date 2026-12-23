<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain\Events;

/** Una cuota vence pronto, o ya venció. */
final readonly class InstallmentDue
{
    /** @param string $dueOn AAAA-MM-DD */
    public function __construct(public string $orderId, public string $studentId, public string $title, public int $part, public int $parts, public string $dueOn, public bool $late) {}
}
