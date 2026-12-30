<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * ¿Dos funciones escritas de otra manera valen lo mismo? Se miran en varios puntos.
 * Solo sirve para reconocer un error típico: la nota la decide el servicio de matemática. Lo que no se entiende no es ese error.
 */
final class Alike
{
    /** Lo que se admite de redondeo en una función del tiempo, como en el servicio: 1.2 % del mayor valor. */
    private const float ROUNDING = 0.012;

    /** @param array<string, float> $values  las variables del docente */
    public static function inTime(string $given, string $other, float $horizon, array $values = []): bool
    {
        $rows = array_map(fn (int $k): array => [...$values, 't' => $horizon * $k / 48], range(0, 48));
        [$a, $b] = [self::heights($given, $rows), self::heights($other, $rows)];
        if ($a === null || $b === null || in_array(null, $a, true) || in_array(null, $b, true)) {
            return false;
        }
        $margin = max(0.0, ...array_map(abs(...), $b)) * self::ROUNDING + 1e-9;

        return array_all($a, fn (float $v, int $k): bool => abs($v - $b[$k]) <= $margin);
    }

    /** @param list<string> $letters */
    public static function everywhere(string $given, string $other, array $letters): bool
    {
        // Siempre los mismos puntos: la misma respuesta recibe el mismo mensaje
        $rows = array_map(fn (int $k): array => array_combine($letters, array_map(fn (int $n): float => 0.21 + fmod(($k + 1) * 0.6180339887 * ($n + 1) + $n * 0.37, 1.5), array_keys($letters))), range(0, 15));
        [$a, $b] = [self::heights($given, $rows), self::heights($other, $rows)];
        $used = 0;
        foreach ($rows as $k => $_) {
            [$x, $y] = [$a[$k] ?? null, $b[$k] ?? null];
            if (($x === null) !== ($y === null)) {
                return false;
            }
            if ($x !== null && $y !== null) {
                $used++;
                if (abs($x - $y) > 1e-6 * max(1, abs($y))) {
                    return false;
                }
            }
        }

        return $used >= 4;
    }

    /**
     * @param  list<array<string, float>>  $rows
     * @return list<float|null>|null
     */
    private static function heights(string $text, array $rows): ?array
    {
        try {
            $formula = Formula::parse($text, array_map(strval(...), array_keys($rows[0])));
        } catch (FormulaError) {
            return null;
        }

        return array_map($formula->value(...), $rows);
    }
}
