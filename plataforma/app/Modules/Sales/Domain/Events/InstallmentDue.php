<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain\Events;

/** Una cuota vence pronto, o ya venció. */
final readonly class InstallmentDue
{
    /**
     * @param  string  $dueOn  AAAA-MM-DD
     * @param  string|null  $name  «la cuota 2 de 5», si se paga por módulos
     * @param  list<string>  $opens  los módulos que abre
     */
    public function __construct(public string $orderId, public string $studentId, public string $title, public int $part, public int $parts, public string $dueOn, public bool $late, public ?string $name = null, public ?string $amount = null, public array $opens = [], public bool $today = false, public bool $byHand = false) {}
}
