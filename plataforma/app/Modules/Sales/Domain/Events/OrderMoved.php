<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain\Events;

/** Una orden pasó a otro estado y alguien tiene que saberlo. */
final readonly class OrderMoved
{
    /**
     * @param  'REVIEW'|'PAID'|'REJECTED'|'CANCELLED'|'REFUNDED'|'EXTRA'|'MOVED'|'FORGIVEN'|'UNPAID'  $to  EXTRA: llegó un pago en línea de una orden ya cerrada · FORGIVEN: esa cuota ya no se cobra · UNPAID: se quitó el pago de una cuota
     * @param  int  $part  1: con este pago empieza; más: sigue lo que ya tenía
     */
    public function __construct(public string $orderId, public string $studentId, public string $to, public string $title, public int $number, public ?string $reason = null, public int $part = 1, public bool $online = false, public bool $isPlan = false) {}
}
