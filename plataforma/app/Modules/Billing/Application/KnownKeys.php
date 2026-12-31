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

    public function complete(array $limits): array
    {
        return PlanKeys::complete($limits);
    }

    public function lines(array $limits, bool $once = false): array
    {
        $lines = [];
        foreach ($limits === [] ? [] : PlanKeys::all() as $key) {
            $value = PlanKeys::in($limits, $key);
            $name = PlanKeys::name($key);
            if ($value === 0 || in_array($key, PlanKeys::notYet(), true)) {
                continue;
            }
            $lines[] = match (true) {
                isset(PlanKeys::FEATURES[$key]) => $name,
                $key === 'STORAGE_MB' => $value === null ? 'Espacio sin límite' : PlanKeys::amount($key, $value).' de espacio',
                $key === 'EXAM_AT_ONCE' => ($value === null ? 'Sin límite de' : 'Hasta '.number_format($value)).' personas rindiendo a la vez',
                // En una prueba o en una cuenta gratis se entregan una sola vez
                $key === 'AI_CREDITS' && $value !== null => number_format($value).' créditos de IA'.($once ? '' : ' al mes'),
                $value === null => "$name sin límite",
                default => 'Hasta '.PlanKeys::amount($key, $value).' '.mb_strtolower($value === 1 ? rtrim($name, 's') : $name),
            };
        }

        return $lines;
    }
}
