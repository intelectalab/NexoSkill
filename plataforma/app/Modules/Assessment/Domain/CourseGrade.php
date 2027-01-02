<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Domain;

/**
 * Nota final de un curso. Es la implementación de referencia del kit (referencia/CourseGrade.php): el único lugar que promedia.
 *
 * - SINGLE: un peso por evaluación. GROUPED: grupos con peso y, dentro, un peso por evaluación.
 * - Los pesos que no suman 100 se reparten en proporción. Peso 0: se muestra y no cuenta.
 * - Sustitutorio: no tiene peso propio y solo reemplaza si su nota es mejor. La regla sale de app.substitute_rule(curso):
 *   LOWEST reemplaza la más baja de su grupo; FIXED, la evaluación elegida ('replaces'), también si el alumno no la rindió.
 * - drop_lowest: quita las más bajas del grupo; siempre queda al menos una.
 * - «fixed» (la asistencia): no es una evaluación, así que un sustitutorio no la reemplaza ni sale por ser la más baja.
 * - Durante el curso, lo pendiente se excluye o vale cero. Para el certificado llama SIEMPRE con $pendingAsZero = true.
 *
 * Todo está en porcentaje. La escala se aplica al mostrar (GradingScale).
 */
final class CourseGrade
{
    /**
     * @param  list<array{id:string, weight:float, group:?string, substitute:bool, percent:?float, replaces?:?string, fixed?:bool}>  $items
     * @param  list<array{id:string, weight:float, drop_lowest:int}>  $groups  vacío = un peso por evaluación
     * @param  ?float  $roundTo  nota máxima de la escala (20, 10…) para redondear al entero; null = sin redondeo
     * @param  'LOWEST'|'FIXED'  $substituteRule
     * @return array{percent:?float, notes:array<string,string>}
     */
    public static function final(array $items, array $groups = [], bool $pendingAsZero = false, ?float $roundTo = null, string $substituteRule = 'LOWEST'): array
    {
        $notes = [];
        $replaced = [];

        foreach ($items as $i => $item) {
            if ($item['percent'] === null && $pendingAsZero && ! $item['substitute']) {
                $items[$i]['percent'] = 0.0;
            }
        }

        foreach ($items as $sub) {
            if (! $sub['substitute'] || $sub['percent'] === null) {
                continue;
            }
            if ($substituteRule === 'FIXED') {
                foreach ($items as $i => $item) {
                    if ($item['id'] === ($sub['replaces'] ?? null) && ! $item['substitute'] && $item['weight'] > 0
                        && ($item['percent'] === null || $sub['percent'] > $item['percent'])) {
                        $items[$i]['percent'] = $sub['percent'];
                        $notes[$item['id']] = 'REPLACED';
                    }
                }

                continue;
            }
            $lowest = null;
            foreach ($items as $i => $item) {
                if ($item['substitute'] || ($item['fixed'] ?? false) || $item['weight'] <= 0 || $item['percent'] === null || isset($replaced[$i])
                    || ($groups !== [] && $item['group'] !== $sub['group'])) {
                    continue;
                }
                if ($lowest === null || $item['percent'] < $items[$lowest]['percent']) {
                    $lowest = $i;
                }
            }
            if ($lowest !== null && $sub['percent'] > $items[$lowest]['percent']) {
                $items[$lowest]['percent'] = $sub['percent'];
                $replaced[$lowest] = true;
                $notes[$items[$lowest]['id']] = 'REPLACED';
            }
        }

        $counted = array_values(array_filter($items, fn (array $x) => ! $x['substitute'] && $x['weight'] > 0 && $x['percent'] !== null));

        if ($groups === []) {
            $percent = self::average($counted);
        } else {
            $sum = 0.0;
            $total = 0.0;
            foreach ($groups as $group) {
                $own = array_values(array_filter($counted, fn (array $x) => $x['group'] === $group['id']));
                usort($own, fn (array $a, array $b) => [$a['fixed'] ?? false, $a['percent']] <=> [$b['fixed'] ?? false, $b['percent']]);   // estable desde PHP 8
                $drop = min($group['drop_lowest'], max(0, count(array_filter($own, fn (array $x) => ! ($x['fixed'] ?? false))) - 1));
                foreach (array_splice($own, 0, $drop) as $out) {
                    $notes[$out['id']] = 'DROPPED';
                }
                $average = self::average($own);
                if ($average !== null && $group['weight'] > 0) {
                    $sum += $group['weight'] * $average;
                    $total += $group['weight'];
                }
            }
            $percent = $total > 0 ? $sum / $total : null;
        }

        if ($percent !== null && $roundTo !== null) {
            $percent = floor($percent * $roundTo / 100 + 0.5 + 1e-9) / $roundTo * 100;
        }

        return ['percent' => $percent === null ? null : round($percent, 4), 'notes' => $notes];
    }

    /** @param list<array{weight:float, percent:?float}> $items */
    private static function average(array $items): ?float
    {
        $weight = array_sum(array_column($items, 'weight'));

        return $weight > 0 ? array_sum(array_map(fn (array $x) => $x['weight'] * $x['percent'], $items)) / $weight : null;
    }
}
