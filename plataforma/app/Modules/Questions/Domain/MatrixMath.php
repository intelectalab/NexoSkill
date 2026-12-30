<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Las cuentas con matrices, sobre números complejos: una matriz real es la misma con la parte imaginaria en cero.
 *
 * @phpstan-import-type Point from Complex
 *
 * @phpstan-type Cells list<list<Point>>
 */
final class MatrixMath
{
    /**
     * @param  Cells  $given
     * @param  Cells  $other
     * @return Cells
     *
     * @throws FormulaError si con esas matrices no se puede. El mensaje es para el docente
     */
    public static function operate(string $operation, array $given, array $other): array
    {
        return match ($operation) {
            'add', 'subtract' => self::together($operation, $given, $other),
            'multiply' => self::times($given, $other),
            'transpose' => array_map(fn (int $c): array => array_column($given, $c), array_keys($given[0])),
            'inverse' => self::inverse($given),
            'determinant' => [[self::determinant($given)]],
            'rank' => [[[(float) count(self::reduced($given)[1]), 0.0]]],
            'rref' => self::tidy(self::reduced($given)[0]),
            default => self::solve($given),
        };
    }

    /**
     * @param  Cells  $a
     * @param  Cells  $b
     * @return Cells
     */
    private static function together(string $operation, array $a, array $b): array
    {
        if (count($a) !== count($b) || count($a[0]) !== count($b[0])) {
            throw new FormulaError('Para sumar o restar, las dos son del mismo tamaño.');
        }
        $one = $operation === 'add' ? Complex::add(...) : Complex::subtract(...);

        return array_map(fn (array $x, array $y): array => array_map($one, $x, $y), $a, $b);
    }

    /**
     * @param  Cells  $a
     * @param  Cells  $b
     * @return Cells
     */
    private static function times(array $a, array $b): array
    {
        if (count($a[0]) !== count($b)) {
            throw new FormulaError('Para multiplicar, la primera tiene tantas columnas como filas la segunda.');
        }

        return array_map(fn (array $row): array => array_map(function (int $c) use ($row, $b): array {
            $sum = [0.0, 0.0];
            foreach ($row as $i => $value) {
                $sum = Complex::add($sum, Complex::times($value, $b[$i][$c]));
            }

            return $sum;
        }, array_keys($b[0])), $a);
    }

    /**
     * @param  Cells  $m
     * @return Cells
     */
    private static function inverse(array $m): array
    {
        $size = count($m);
        if (count($m[0]) !== $size) {
            throw new FormulaError('Solo una matriz cuadrada tiene inversa.');
        }
        $wide = array_map(fn (array $row, int $r): array => [...$row, ...array_map(fn (int $c): array => [$c === $r ? 1.0 : 0.0, 0.0], range(0, $size - 1))], $m, array_keys($m));
        [$done, $pivots] = self::reduced($wide, $size, 1e-9);
        if (count($pivots) < $size) {
            throw new FormulaError('Con algunos valores no tiene inversa. Cámbialos o agrega una condición.');
        }

        return self::tidy(array_map(fn (array $row): array => array_slice($row, $size), $done));
    }

    /**
     * @param  Cells  $m
     * @return Point
     */
    private static function determinant(array $m): array
    {
        if (count($m[0]) !== count($m)) {
            throw new FormulaError('Solo una matriz cuadrada tiene determinante.');
        }
        [, $pivots, $product] = self::reduced($m);

        return count($pivots) < count($m) ? [0.0, 0.0] : self::tidy([[$product]])[0][0];
    }

    /**
     * La matriz aumentada: la última columna son los términos independientes. Solo sirve si hay una única solución; lo
     * demás se pregunta con el rango o la forma escalonada.
     *
     * @param  Cells  $m
     * @return Cells una columna, con el valor de cada incógnita
     */
    private static function solve(array $m): array
    {
        $unknowns = count($m[0]) - 1;
        if ($unknowns < 1) {
            throw new FormulaError('Escribe la matriz aumentada: la última columna son los resultados de cada ecuación.');
        }
        [$done, $pivots] = self::reduced($m);
        if (in_array($unknowns, $pivots, true)) {
            throw new FormulaError('Con algunos valores el sistema no tiene solución. Cámbialos o agrega una condición. Si eso es lo que preguntas, pide el rango o la forma escalonada.');
        }
        if (count($pivots) < $unknowns) {
            throw new FormulaError('Con algunos valores el sistema tiene infinitas soluciones. Cámbialos o agrega una condición. Si eso es lo que preguntas, pide el rango o la forma escalonada.');
        }

        return self::tidy(array_map(fn (array $row): array => [$row[$unknowns]], array_slice($done, 0, $unknowns)));
    }

    /**
     * La forma escalonada reducida, con sus columnas pivote y el producto de los pivotes, que es el determinante.
     *
     * @param  Cells  $m
     * @param  int|null  $columns  en cuántas columnas se busca pivote; null, en todas
     * @param  float|null  $tiny  desde dónde un número es cero; null, en proporción al mayor de la matriz
     * @return array{Cells, list<int>, Point}
     */
    private static function reduced(array $m, ?int $columns = null, ?float $tiny = null): array
    {
        $tiny ??= 1e-10 * max([0.0, ...array_map(Complex::size(...), array_merge(...$m))]);
        [$pivots, $product] = [[], [1.0, 0.0]];
        for ($c = 0; $c < ($columns ?? count($m[0])) && count($pivots) < count($m); $c++) {
            $at = $best = count($pivots);
            for ($r = $at; $r < count($m); $r++) {
                $best = Complex::size($m[$r][$c]) > Complex::size($m[$best][$c]) ? $r : $best;
            }
            $by = $m[$best][$c];
            if (Complex::size($by) <= $tiny) {
                continue;
            }
            $product = Complex::times($product, $at === $best ? $by : [-$by[0], -$by[1]]);
            [$m[$at], $m[$best]] = [$m[$best], $m[$at]];
            $m[$at] = array_map(fn (array $v): array => Complex::over($v, $by) ?? [0.0, 0.0], $m[$at]);
            foreach ($m as $r => $row) {
                $times = $row[$c];
                $m[$r] = $r === $at ? $row : array_map(fn (array $v, array $p): array => Complex::subtract($v, Complex::times($times, $p)), $row, $m[$at]);
            }
            $pivots[] = $c;
        }

        return [$m, $pivots, $product];
    }

    /**
     * Sin los restos de la máquina, ni «-0».
     *
     * @param  Cells  $m
     * @return Cells
     */
    private static function tidy(array $m): array
    {
        $clean = fn (float $v): float => (abs($v - round($v)) < 1e-9 * max(1, abs($v)) ? round($v) : round($v, 12)) + 0.0;

        return array_map(fn (array $row): array => array_map(fn (array $v): array => [$clean($v[0]), $clean($v[1])], $row), $m);
    }
}
