<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/** Unidades de medida: 72 km/h es lo mismo que 20 m/s. */
final class Units
{
    /** Cuánto vale en unidades básicas y sus exponentes de m, kg, s, A, K, mol, cd y °C. */
    private const array SYMBOLS = [
        'm' => [1, [1]], 'g' => [1e-3, [0, 1]], 's' => [1, [0, 0, 1]], 'A' => [1, [0, 0, 0, 1]], 'K' => [1, [0, 0, 0, 0, 1]],
        'mol' => [1, [0, 0, 0, 0, 0, 1]], 'cd' => [1, [0, 0, 0, 0, 0, 0, 1]],
        'Hz' => [1, [0, 0, -1]], 'N' => [1, [1, 1, -2]], 'Pa' => [1, [-1, 1, -2]], 'J' => [1, [2, 1, -2]], 'W' => [1, [2, 1, -3]],
        'C' => [1, [0, 0, 1, 1]], 'V' => [1, [2, 1, -3, -1]], 'Ω' => [1, [2, 1, -3, -2]], 'F' => [1, [-2, -1, 4, 2]],
        'H' => [1, [2, 1, -2, -2]], 'T' => [1, [0, 1, -2, -1]], 'Wb' => [1, [2, 1, -2, -1]], 'S' => [1, [-2, -1, 3, 2]],
        'L' => [1e-3, [3]], 'l' => [1e-3, [3]], 'eV' => [1.602176634e-19, [2, 1, -2]], 'cal' => [4.184, [2, 1, -2]], 'bar' => [1e5, [-1, 1, -2]],
    ];

    /** Estas no llevan prefijo. */
    private const array ALONE = [
        'min' => [60, [0, 0, 1]], 'h' => [3600, [0, 0, 1]], 'd' => [86400, [0, 0, 1]], 't' => [1000, [0, 1]], 'ha' => [1e4, [2]],
        'atm' => [101325, [-1, 1, -2]], 'mmHg' => [133.322387415, [-1, 1, -2]], 'rad' => [1, []], '°' => [M_PI / 180, []], '%' => [0.01, []],
        '°C' => [1, [0, 0, 0, 0, 0, 0, 0, 1]],
    ];

    private const array PREFIXES = ['da' => 10, 'k' => 1e3, 'M' => 1e6, 'G' => 1e9, 'h' => 100, 'd' => 0.1, 'c' => 0.01, 'm' => 1e-3, 'µ' => 1e-6, 'u' => 1e-6, 'n' => 1e-9, 'p' => 1e-12];

    private const array WRITTEN = ["\u{2126}" => 'Ω', 'ohmios' => 'Ω', 'ohmio' => 'Ω', 'ohms' => 'Ω', 'ohm' => 'Ω', "\u{03BC}" => 'µ', 'mcg' => 'µg', 'º' => '°', '²' => '^2', '³' => '^3', '⁻¹' => '^-1', '⁻²' => '^-2', '·' => '*', '⋅' => '*', '×' => '*', '−' => '-', 'seg' => 's', 'hr' => 'h', 'lt' => 'L'];

    /** @return array{float, list<int>}|null null si no la conocemos */
    public static function read(string $text): ?array
    {
        $text = (string) preg_replace('/\s*([*\/^()])\s*/', '$1', trim(strtr($text, self::WRITTEN)));
        $text = (string) preg_replace('/\s+/', '*', $text);
        if ($text === '' || strlen($text) > 40) {
            return null;
        }
        $at = 0;
        $unit = self::product($text, $at);

        return $unit !== null && $at === strlen($text) ? $unit : null;
    }

    public static function same(string $a, string $b): bool
    {
        [$x, $y] = [self::read($a), self::read($b)];

        return $x !== null && $y !== null ? $x[1] === $y[1] : PlainText::same($a, $b, false);
    }

    /** ¿Es la misma unidad, y no solo una que mide lo mismo? «mL» y «ml» sí; «mL» y «L» no. */
    public static function alike(string $a, string $b): bool
    {
        $tidy = fn (string $text): string => (string) preg_replace(['/[\s\p{Z}]+/u', '/(?<!\p{L})([dcmµ]?)l(?!\p{L})/u'], ['', '$1L'], strtr($text, self::WRITTEN));
        [$x, $y] = [$tidy($a), $tidy($b)];

        // En las conocidas la mayúscula importa: «Mg» no es «mg»
        return $x === $y || ((self::read($a) === null || self::read($b) === null) && PlainText::same($x, $y, false, false));
    }

    /** Pasa un número de una unidad a otra que mide lo mismo. */
    public static function convert(float $value, string $from, string $to): float
    {
        [$x, $y] = [self::read($from), self::read($to)];

        return $x === null || $y === null ? $value : $value * $x[0] / $y[0];
    }

    /** @return array{float, list<int>}|null */
    private static function product(string $text, int &$at): ?array
    {
        [$factor, $powers, $sign] = [1.0, array_fill(0, 8, 0), 1];
        while (true) {
            $one = self::factor($text, $at);
            if ($one === null) {
                return null;
            }
            $factor *= $one[0] ** $sign;
            $powers = array_map(fn (int $a, int $b): int => $a + $sign * $b, $powers, $one[1]);
            $next = $text[$at] ?? '';
            if ($next !== '*' && $next !== '/') {
                return [$factor, $powers];
            }
            $sign = $next === '/' ? -1 : 1;
            $at++;
        }
    }

    /** @return array{float, list<int>}|null */
    private static function factor(string $text, int &$at): ?array
    {
        if (($text[$at] ?? '') === '(') {
            $at++;
            $unit = self::product($text, $at);
            if ($unit === null || ($text[$at] ?? '') !== ')') {
                return null;
            }
            $at++;
        } elseif (($text[$at] ?? '') === '1' && ($text[$at + 1] ?? '') === '/') {
            $at++;

            return [1.0, array_fill(0, 8, 0)];
        } elseif (preg_match('/\G[^\d*\/^()\-]+/', $text, $m, 0, $at) === 1) {
            $unit = self::symbol($m[0]);
            $at += strlen($m[0]);
        } else {
            return null;
        }
        if ($unit !== null && preg_match('/\G\^?\(?(-?[1-9])\)?/', $text, $m, 0, $at) === 1) {
            $at += strlen($m[0]);
            $n = (int) $m[1];

            return [$unit[0] ** $n, array_map(fn (int $p): int => $p * $n, $unit[1])];
        }

        return $unit;
    }

    /** @return array{float, list<int>}|null */
    private static function symbol(string $name): ?array
    {
        $found = self::ALONE[$name] ?? self::SYMBOLS[$name] ?? null;
        $times = 1;
        foreach ($found === null ? self::PREFIXES : [] as $prefix => $size) {
            $rest = substr($name, strlen($prefix));
            if (str_starts_with($name, $prefix) && isset(self::SYMBOLS[$rest])) {
                [$found, $times] = [self::SYMBOLS[$rest], $size];
                break;
            }
        }

        return $found === null ? null : [(float) $found[0] * $times, array_pad($found[1], 8, 0)];
    }
}
