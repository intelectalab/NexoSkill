<?php

declare(strict_types=1);

namespace App\Modules\Academic\Domain;

/**
 * Nota final de un curso (docs/18 §5). Reemplaza a GradebookService::finalPercent del módulo Academic.
 *
 * - SINGLE: un peso por evaluación. GROUPED: grupos con peso y, dentro, un peso por evaluación.
 * - Los pesos que no suman 100 se reparten en proporción. Peso 0: se muestra y no cuenta.
 * - Sustitutorio: no tiene peso propio y solo reemplaza si su nota es mejor. La regla sale de app.substitute_rule(curso):
 *   LOWEST reemplaza la más baja de su grupo; FIXED, la evaluación elegida ('replaces'), también si el alumno no la rindió.
 * - drop_lowest: quita las más bajas del grupo; siempre queda al menos una.
 * - Durante el curso, lo pendiente se excluye o vale cero. Para el certificado llama SIEMPRE con $pendingAsZero = true.
 *
 * Todo está en porcentaje. La escala se aplica al mostrar (GradingScale).
 * Prueba: php referencia/CourseGrade.php
 */
final class CourseGrade
{
    /**
     * @param  list<array{id:string, weight:float, group:?string, substitute:bool, percent:?float, replaces?:?string}>  $items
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
                if ($item['substitute'] || $item['weight'] <= 0 || $item['percent'] === null || isset($replaced[$i])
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
                usort($own, fn (array $a, array $b) => $a['percent'] <=> $b['percent']);   // estable desde PHP 8
                $drop = min($group['drop_lowest'], max(0, count($own) - 1));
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

if (PHP_SAPI === 'cli' && realpath($argv[0]) === __FILE__) {
    if (($argv[1] ?? '') === '--stdin') {   // para comparar con otra implementación
        foreach (json_decode(stream_get_contents(STDIN), true) as $c) {
            echo json_encode(CourseGrade::final($c[0], $c[1], $c[2], $c[3], $c[4] ?? 'LOWEST')['percent']), "\n";
        }
        exit;
    }
    $n = 0;
    $is = function (?float $got, ?float $want) use (&$n): void {
        $n++;
        if ($got !== $want && abs(($got ?? -1) - ($want ?? -1)) > 0.001) {
            fwrite(STDERR, "FALLA {$n}: ".var_export($got, true).' en lugar de '.var_export($want, true)."\n");
            exit(1);
        }
    };
    $x = fn (string $id, float $w, ?float $p, ?string $g = null, bool $s = false) => ['id' => $id, 'weight' => $w, 'group' => $g, 'substitute' => $s, 'percent' => $p];
    $abc = [$x('a', 10, 50.0), $x('b', 20, 100.0), $x('c', 70, null)];
    $is(CourseGrade::final($abc)['percent'], 83.3333);                        // lo pendiente no cuenta
    $is(CourseGrade::final($abc, [], true)['percent'], 25.0);                 // lo pendiente vale cero
    $is(CourseGrade::final([...$abc, $x('s', 0, 80.0, null, true)])['percent'], 93.3333);   // sustitutorio mejor
    $is(CourseGrade::final([...$abc, $x('s', 0, 40.0, null, true)])['percent'], 83.3333);   // sustitutorio peor
    $fix = fn (float $p, ?string $to) => CourseGrade::final([...$abc, $x('s', 0, $p, null, true) + ['replaces' => $to]], [], false, null, 'FIXED')['percent'];
    $is($fix(80.0, null), 83.3333);   // sin elegir a cuál, no cambia
    $is($fix(80.0, 'b'), 83.3333);    // la elegida es mejor
    $is($fix(80.0, 'a'), 93.3333);
    $is($fix(80.0, 'c'), 81.0);       // no rindió la elegida
    $g = [['id' => 'p', 'weight' => 40.0, 'drop_lowest' => 1], ['id' => 'e', 'weight' => 60.0, 'drop_lowest' => 0]];
    $is(CourseGrade::final([$x('a', 10, 50.0, 'p'), $x('b', 20, 100.0, 'p'), $x('d', 10, 80.0, 'p'), $x('c', 70, 52.5, 'e')], $g)['percent'], 68.8333);
    $is(CourseGrade::final([$x('a', 1, 40.0, 'p')], [['id' => 'p', 'weight' => 1.0, 'drop_lowest' => 3]])['percent'], 40.0);   // nunca quita todas
    $is(CourseGrade::final([$x('a', 1, 52.5)], [], false, 20.0)['percent'], 55.0);          // 10.5 sube a 11
    $is(CourseGrade::final([$x('a', 1, 52.45)], [], false, 20.0)['percent'], 50.0);         // 10.49 baja a 10
    $is(CourseGrade::final([$x('a', 0, 90.0)])['percent'], null);                            // nada cuenta
    echo "OK: {$n} casos de nota final\n";
}
