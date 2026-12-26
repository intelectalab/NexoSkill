<?php

declare(strict_types=1);

namespace App\Modules\Billing\Domain\Events;

/** Una institución que ya es cliente quiere otro plan. */
final readonly class PlanWanted
{
    public function __construct(public string $tenantId, public string $institution, public string $person, public string $email, public string $plan, public string $message) {}
}
