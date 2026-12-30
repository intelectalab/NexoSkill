<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

use Random\Engine\Mt19937;
use Random\Randomizer;

/**
 * Una ecuación, para saber si otra dice lo mismo: si tiene las mismas soluciones reales. x + 1 = 0 y 2x + 2 = 0 son la misma.
 *
 * No despeja nada: busca dónde se cumple y mira si la otra se cumple ahí, en los dos sentidos. Con varias letras fija
 * todas menos una en valores elegidos, y repite con cada letra. Ve las soluciones entre -1000 y 1000.
 */
final class Equation
{
    private const int STEPS = 800;

    private const int MAX_ROOTS = 60;

    /** @param  array<string, float>  $values  las variables del docente */
    private function __construct(private readonly Formula $left, private readonly Formula $right, private readonly array $values) {}

    /**
     * @param  list<string>  $letters
     * @param  array<string, float>  $values
     *
     * @throws FormulaError
     */
    public static function read(string $text, array $letters, array $values = []): self
    {
        $sides = self::sides($text);
        $names = [...$letters, ...array_keys($values)];

        return new self(Formula::parse($sides[0], $names), Formula::parse($sides[1], $names), $values);
    }

    /**
     * @return array{string, string}
     *
     * @throws FormulaError
     */
    public static function sides(string $text): array
    {
        $sides = explode('=', $text);
        if (count($sides) !== 2 || trim($sides[0]) === '' || trim($sides[1]) === '') {
            throw new FormulaError('Escribe una ecuación, con un solo signo «=», como 2x + y = 3.');
        }

        return [$sides[0], $sides[1]];
    }

    /** @param list<string> $letters */
    public function hasSolutions(array $letters, bool $positive): bool
    {
        foreach (self::places($letters, $positive) as [$letter, $fixed]) {
            $roots = $this->roots($letter, $fixed, $positive);
            if ($roots !== [] && count($roots) < self::MAX_ROOTS) {
                return true;
            }
        }

        return false;
    }

    /** @param list<string> $letters */
    public function isLike(self $other, array $letters, bool $positive): bool
    {
        $isSame = false;
        foreach (self::places($letters, $positive) as [$letter, $fixed]) {
            [$mine, $theirs] = [$this->roots($letter, $fixed, $positive), $other->roots($letter, $fixed, $positive)];
            if (array_any($mine, fn (float $x): bool => ! $other->holds($letter, $x, $fixed)) || array_any($theirs, fn (float $x): bool => ! $this->holds($letter, $x, $fixed))) {
                return false;
            }
            $isSame = $isSame || $mine !== [];
        }

        return $isSame;
    }

    /**
     * Qué letra se busca y cuánto valen las demás. Siempre los mismos valores: la misma respuesta recibe la misma nota.
     *
     * @param  list<string>  $letters
     * @return list<array{string, array<string, float>}>
     */
    private static function places(array $letters, bool $positive): array
    {
        $random = new Randomizer(new Mt19937(20270101));
        $out = [];
        foreach ($letters as $letter) {
            foreach (count($letters) === 1 ? [1] : [0.3, 1, 2.5, 5] as $size) {
                $fixed = [];
                foreach (array_diff($letters, [$letter]) as $other) {
                    $fixed[$other] = $size * $random->getInt(200, 999) / 1000 * ($positive || $random->getInt(0, 1) === 1 ? 1 : -1);
                }
                $out[] = [$letter, $fixed];
            }
        }

        return $out;
    }

    /** @param array<string, float> $fixed */
    private function gap(string $letter, float $x, array $fixed): ?float
    {
        $at = [...$this->values, ...$fixed, $letter => $x];
        [$a, $b] = [$this->left->value($at), $this->right->value($at)];

        return $a === null || $b === null ? null : $a - $b;
    }

    /**
     * ¿Se cumple en x? Los dos lados casi iguales, comparados con lo que se separan muy cerca de ahí.
     *
     * @param  array<string, float>  $fixed
     */
    private function holds(string $letter, float $x, array $fixed): bool
    {
        $here = $this->gap($letter, $x, $fixed);
        $step = 1e-3 * max(1, abs($x));
        $near = max(abs($this->gap($letter, $x - $step, $fixed) ?? 0.0), abs($this->gap($letter, $x + $step, $fixed) ?? 0.0));

        return $here !== null && abs($here) <= 1e-4 * $near + 1e-13;
    }

    /**
     * Dónde se cumple: donde la diferencia entre los lados cambia de signo, o donde llega a cero sin cruzarlo.
     *
     * @param  array<string, float>  $fixed
     * @return list<float>
     */
    private function roots(string $letter, array $fixed, bool $positive): array
    {
        // Más juntos cerca del cero, donde están casi todas las soluciones de clase
        $reach = asinh(1000 / 0.5);
        $at = fn (int $i): float => $positive ? 1e-3 * 1e6 ** ($i / self::STEPS) : 0.5 * sinh($reach * (2 * $i / self::STEPS - 1));
        $points = array_map($at, range(0, self::STEPS));
        $gaps = array_map(fn (float $x): ?float => $this->gap($letter, $x, $fixed), $points);
        $out = [];
        $keep = function (float $x) use (&$out, $letter, $fixed): void {
            if ($this->holds($letter, $x, $fixed) && ($out === [] || abs($x - end($out)) > 1e-6 * max(1, abs($x)))) {
                $out[] = $x;
            }
        };
        for ($i = 0; $i <= self::STEPS && count($out) < self::MAX_ROOTS; $i++) {
            [$before, $here, $after] = [$gaps[$i - 1] ?? null, $gaps[$i], $gaps[$i + 1] ?? null];
            if ($here === null) {
                continue;
            }
            if ($here == 0.0) {
                $keep($points[$i]);
            } elseif ($after !== null && $here * $after < 0) {
                $keep($this->crossing($letter, $points[$i], $points[$i + 1], $here > 0, $fixed));
            } elseif ($before !== null && $after !== null && $before * $here > 0 && abs($here) <= abs($before) && abs($here) <= abs($after)) {
                $keep($this->touching($letter, $points[$i - 1], $points[$i + 1], $fixed));
            }
        }

        return $out;
    }

    /** @param array<string, float> $fixed */
    private function crossing(string $letter, float $from, float $to, bool $isDown, array $fixed): float
    {
        for ($n = 0; $n < 60; $n++) {
            $middle = ($from + $to) / 2;
            if ((($this->gap($letter, $middle, $fixed) ?? 0.0) > 0) === $isDown) {
                $from = $middle;
            } else {
                $to = $middle;
            }
        }

        // De los dos extremos, el que mejor cumple: en 3x = 15 es exactamente 5
        return abs($this->gap($letter, $from, $fixed) ?? INF) < abs($this->gap($letter, $to, $fixed) ?? INF) ? $from : $to;
    }

    /** @param array<string, float> $fixed */
    private function touching(string $letter, float $from, float $to, array $fixed): float
    {
        $size = fn (float $x): float => abs($this->gap($letter, $x, $fixed) ?? INF);
        for ($n = 0; $n < 80; $n++) {
            [$a, $b] = [$from + ($to - $from) / 3, $to - ($to - $from) / 3];
            if ($size($a) < $size($b)) {
                $to = $b;
            } else {
                $from = $a;
            }
        }

        return ($from + $to) / 2;
    }
}
