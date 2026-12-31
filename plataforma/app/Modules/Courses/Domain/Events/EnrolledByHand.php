<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

use App\Modules\Courses\Application\Contracts\HandPay;

/** La institución matriculó a estas personas, que no estaban en el curso. Se atiende en la misma transacción. */
final readonly class EnrolledByHand
{
    /** @param list<string> $studentIds */
    public function __construct(public string $courseId, public array $studentIds, public HandPay $pay) {}
}
