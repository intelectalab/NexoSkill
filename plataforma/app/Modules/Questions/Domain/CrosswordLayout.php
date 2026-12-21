<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use Random\Randomizer;

/**
 * Cruza las palabras: coloca la más larga y va sumando las que comparten una letra, sin que dos queden pegadas.
 * Prueba varios órdenes y se queda con la cuadrícula más chica.
 *
 * @phpstan-type Place array{row: int, col: int, down: bool}
 */
final class CrosswordLayout
{
    /** Más columnas no caben en un teléfono con casillas que se puedan tocar. */
    public const int MAX_COLS = 12;

    private const int MAX_ROWS = 15;

    private const int ATTEMPTS = 40;

    /** @var array<string, string> */
    private array $cells = [];

    /** @var array<int, Place> */
    private array $places = [];

    /** @param list<list<string>> $words */
    private function __construct(private readonly array $words) {}

    /**
     * @param  non-empty-list<list<string>>  $words  cada palabra, letra por letra
     * @return array{rows: int, cols: int, places: array<int, Place>} las que no cruzaron no están en «places»
     */
    public static function arrange(array $words, Randomizer $random): array
    {
        $best = null;
        for ($attempt = 0; $attempt < self::ATTEMPTS; $attempt++) {
            $order = $random->shuffleArray(array_keys($words));
            usort($order, fn (int $a, int $b): int => count($words[$b]) <=> count($words[$a]));
            // Desde el segundo intento la primera palabra cambia: a veces la más larga no es buen comienzo
            if ($attempt > 0) {
                $first = $order[$attempt % count($order)];
                $order = [$first, ...array_values(array_diff($order, [$first]))];
            }
            $layout = (new self($words))->fill($order);
            $score = [-count($layout['places']), $layout['cols'] * $layout['rows']];
            if ($best === null || $score < $best[0]) {
                $best = [$score, $layout];
            }
        }

        return $best[1];
    }

    /**
     * @param  list<int>  $order
     * @return array{rows: int, cols: int, places: array<int, Place>}
     */
    private function fill(array $order): array
    {
        $this->put($order[0], ['row' => 0, 'col' => 0, 'down' => count($this->words[$order[0]]) > self::MAX_COLS]);
        $left = array_slice($order, 1);
        do {
            $placed = false;
            foreach ($left as $i => $word) {
                $place = $this->bestPlace($word);
                if ($place !== null) {
                    $this->put($word, $place);
                    unset($left[$i]);
                    $placed = true;
                }
            }
        } while ($placed && $left !== []);

        [$top, $leftmost, $bottom, $right] = $this->bounds([]);

        return ['rows' => $bottom - $top + 1, 'cols' => $right - $leftmost + 1,
            'places' => array_map(fn (array $p): array => [...$p, 'row' => $p['row'] - $top, 'col' => $p['col'] - $leftmost], $this->places)];
    }

    /** @return Place|null */
    private function bestPlace(int $word): ?array
    {
        $best = null;
        foreach ($this->cells as $key => $letter) {
            [$row, $col] = array_map(intval(...), explode(',', $key));
            foreach (array_keys($this->words[$word], $letter, true) as $at) {
                foreach ([true, false] as $down) {
                    $place = ['row' => $row - ($down ? $at : 0), 'col' => $col - ($down ? 0 : $at), 'down' => $down];
                    $crossings = $this->crossings($word, $place);
                    if ($crossings === 0) {
                        continue;
                    }
                    [$top, $left, $bottom, $right] = $this->bounds($this->cellsOf($word, $place));
                    [$rows, $cols] = [$bottom - $top + 1, $right - $left + 1];
                    if ($rows > self::MAX_ROWS || $cols > self::MAX_COLS) {
                        continue;
                    }
                    $score = [-$crossings, $rows * $cols];
                    if ($best === null || $score < $best[0]) {
                        $best = [$score, $place];
                    }
                }
            }
        }

        return $best[1] ?? null;
    }

    /**
     * Cuántas letras comparte ahí. Cero si no se puede poner.
     *
     * @param  Place  $place
     */
    private function crossings(int $word, array $place): int
    {
        [$dr, $dc] = $place['down'] ? [1, 0] : [0, 1];
        $length = count($this->words[$word]);
        // Antes y después de la palabra tiene que haber un espacio
        foreach ([-1, $length] as $end) {
            if ($this->at($place['row'] + $dr * $end, $place['col'] + $dc * $end) !== null) {
                return 0;
            }
        }

        $crossings = 0;
        foreach ($this->words[$word] as $i => $letter) {
            [$row, $col] = [$place['row'] + $dr * $i, $place['col'] + $dc * $i];
            $there = $this->at($row, $col);
            if ($there === $letter) {
                $crossings++;
            } elseif ($there !== null || $this->at($row + $dc, $col + $dr) !== null || $this->at($row - $dc, $col - $dr) !== null) {
                return 0;
            }
        }

        // Todas compartidas: quedaría encima de otra palabra
        return $crossings === $length ? 0 : $crossings;
    }

    private function at(int $row, int $col): ?string
    {
        return $this->cells["$row,$col"] ?? null;
    }

    /** @param Place $place */
    private function put(int $word, array $place): void
    {
        $this->places[$word] = $place;
        foreach ($this->cellsOf($word, $place) as $i => $key) {
            $this->cells[$key] = $this->words[$word][$i];
        }
    }

    /**
     * @param  Place  $place
     * @return list<string>
     */
    private function cellsOf(int $word, array $place): array
    {
        return self::cells($place, count($this->words[$word]));
    }

    /**
     * Las casillas que ocupa una palabra, como «fila,columna».
     *
     * @param  Place  $place
     * @return list<string>
     */
    public static function cells(array $place, int $length): array
    {
        return array_map(fn (int $i): string => ($place['row'] + ($place['down'] ? $i : 0)).','.($place['col'] + ($place['down'] ? 0 : $i)), range(0, $length - 1));
    }

    /**
     * @param  list<string>  $extra  casillas de una palabra que todavía no se puso
     * @return array{int, int, int, int} arriba, izquierda, abajo, derecha
     */
    private function bounds(array $extra): array
    {
        $rows = $cols = [0];
        foreach ([...array_keys($this->cells), ...$extra] as $i => $key) {
            [$rows[$i], $cols[$i]] = array_map(intval(...), explode(',', $key));
        }

        return [min($rows), min($cols), max($rows), max($cols)];
    }
}
