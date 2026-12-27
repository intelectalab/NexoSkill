<?php

declare(strict_types=1);

namespace App\Modules\Billing\Application;

use App\Modules\Billing\Application\Contracts\PlanCatalog;
use App\Modules\Billing\Domain\PlanKeys;

final class KnownKeys implements PlanCatalog
{
    public function keys(): array
    {
        $kinds = ['COUNT' => PlanKeys::COUNTED, 'AMOUNT' => PlanKeys::AMOUNTS, 'FEATURE' => PlanKeys::FEATURES];
        $found = [];
        foreach ($kinds as $kind => $keys) {
            foreach ($keys as $key => $name) {
                $found[] = ['key' => $key, 'name' => $name, 'kind' => $kind];
            }
        }

        return $found;
    }

    public function lines(array $limits): array
    {
        $lines = [];
        foreach ($limits === [] ? [] : PlanKeys::all() as $key) {
            $value = array_key_exists($key, $limits) ? $limits[$key] : 0;
            $name = PlanKeys::name($key);
            if ($value === 0 || in_array($key, PlanKeys::notYet(), true)) {
                continue;
            }
            $lines[] = match (true) {
                isset(PlanKeys::FEATURES[$key]) => $name,
                $key === 'STORAGE_MB' => $value === null ? 'Espacio sin límite' : PlanKeys::amount($key, $value).' de espacio',
                $value === null => "$name sin límite",
                default => 'Hasta '.PlanKeys::amount($key, $value).' '.mb_strtolower($value === 1 ? rtrim($name, 's') : $name),
            };
        }

        return $lines;
    }
}
