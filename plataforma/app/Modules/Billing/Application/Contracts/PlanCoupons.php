<?php

declare(strict_types=1);

namespace App\Modules\Billing\Application\Contracts;

use Illuminate\Validation\ValidationException;

/** Los cupones con los que NexoSkill rebaja sus planes. */
interface PlanCoupons
{
    /**
     * El cupón, si esa institución puede usarlo hoy.
     *
     * @return array{id: string, code: string, percent: int}
     *
     * @throws ValidationException en el campo «coupon»
     */
    public function usable(string $code, string $tenantId): array;
}
