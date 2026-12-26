<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain\Events;

/** Ya no falta ningún pago de ese curso. Su certificado puede haber estado esperándolo. */
final readonly class PaymentsCompleted
{
    public function __construct(public string $courseId, public string $studentId) {}
}
