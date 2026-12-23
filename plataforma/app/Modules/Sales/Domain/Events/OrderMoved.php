<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain\Events;

/** Una orden pasó a otro estado y alguien tiene que saberlo. */
final readonly class OrderMoved
{
    /** @param  'REVIEW'|'PAID'|'REJECTED'|'CANCELLED'|'REFUNDED'  $to */
    public function __construct(public string $orderId, public string $studentId, public string $to, public string $title, public int $number, public ?string $reason = null, public int $part = 1) {}
}
