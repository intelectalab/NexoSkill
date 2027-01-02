<?php

declare(strict_types=1);

namespace App\Modules\Billing\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Modules\Billing\Domain\PlanKeys;
use App\Modules\Billing\Domain\PlanLimit;
use Illuminate\Support\Facades\DB;

final class CurrentPlan implements Plan
{
    public function allows(string $key): bool
    {
        return self::cap($key) !== 0;
    }

    public function fits(string $key, int $add = 1): bool
    {
        return (bool) DB::scalar('select app.fits(?, ?)', [$key, $add]);
    }

    public function left(string $key): ?int
    {
        if ($key === 'STUDENTS') {
            return $this->fits($key) ? null : 0;
        }
        $cap = self::cap($key);

        return $cap === null ? null : max(0, $cap - (int) DB::scalar('select app.plan_used(app.tenant_id(), ?)', [$key]));
    }

    public function refusal(string $key): ?string
    {
        return $this->allows($key) ? null : PlanKeys::sentence($key, 0);
    }

    public function full(string $key): string
    {
        return PlanKeys::sentence($key, self::cap($key) ?? 0);
    }

    public function demand(string $key): void
    {
        $this->allows($key) || throw new PlanLimit($key, 0, 0);
    }

    private static function cap(string $key): ?int
    {
        $cap = DB::scalar('select app.limit_of(?)', [$key]);

        return $cap === null ? null : (int) $cap;
    }
}
