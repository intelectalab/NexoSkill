<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain\Events;

/** Terminó el plan por mes de alguien. */
final readonly class PlanEnded
{
    /** @param bool $unpaid  no llegó el pago del mes; si no, lo canceló o se anuló */
    public function __construct(public string $subscriptionId, public string $studentId, public string $title, public bool $unpaid) {}
}
