<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain;

/** Cómo se vende: a cuánto, con qué cupón y en cuántas cuotas. */
final readonly class Terms
{
    public function __construct(public int $total, public int $parts = 1, public int $discount = 0, public ?string $couponId = null, public ?string $couponCode = null, public int $percent = 0) {}
}
