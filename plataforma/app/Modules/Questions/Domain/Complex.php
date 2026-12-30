<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Las operaciones con números complejos, cada uno como [parte real, parte imaginaria]. Las raíces y los logaritmos
 * dan su valor principal. Con las dos partes imaginarias en cero sale lo mismo que con números reales.
 *
 * @phpstan-type Point array{float, float}
 */
final class Complex
{
    /**
     * @param  Point  $a
     * @param  Point  $b
     * @return Point
     */
    public static function add(array $a, array $b): array
    {
        return [$a[0] + $b[0], $a[1] + $b[1]];
    }

    /**
     * @param  Point  $a
     * @param  Point  $b
     * @return Point
     */
    public static function subtract(array $a, array $b): array
    {
        return [$a[0] - $b[0], $a[1] - $b[1]];
    }

    /**
     * @param  Point  $a
     * @param  Point  $b
     * @return Point
     */
    public static function times(array $a, array $b): array
    {
        return [$a[0] * $b[0] - $a[1] * $b[1], $a[0] * $b[1] + $a[1] * $b[0]];
    }

    /**
     * @param  Point  $a
     * @param  Point  $b
     * @return Point|null null si divide entre cero
     */
    public static function over(array $a, array $b): ?array
    {
        if ($b[1] == 0.0) {
            return $b[0] == 0.0 ? null : [$a[0] / $b[0], $a[1] / $b[0]];
        }
        $size = $b[0] ** 2 + $b[1] ** 2;

        return [($a[0] * $b[0] + $a[1] * $b[1]) / $size, ($a[1] * $b[0] - $a[0] * $b[1]) / $size];
    }

    /** @param Point $a */
    public static function size(array $a): float
    {
        return $a[1] == 0.0 ? abs($a[0]) : hypot($a[0], $a[1]);
    }

    /**
     * @param  Point  $a
     * @param  Point  $b
     * @return Point|null
     */
    public static function power(array $a, array $b): ?array
    {
        if (self::size($a) == 0.0) {
            return $b[1] == 0.0 && $b[0] >= 0 ? [$b[0] == 0.0 ? 1.0 : 0.0, 0.0] : null;
        }
        if ($b[1] == 0.0 && abs($b[0]) <= 100 && floor($b[0]) === $b[0]) {
            // Multiplicando, (1+i)^2 es 2i sin restos
            $out = [1.0, 0.0];
            for ($n = abs($b[0]); $n > 0; $n--) {
                $out = self::times($out, $a);
            }

            return $b[0] < 0 ? self::over([1.0, 0.0], $out) : $out;
        }
        if ($a[1] == 0.0 && $b[1] == 0.0 && $a[0] > 0) {
            return [$a[0] ** $b[0], 0.0];
        }

        return self::exp(self::times($b, [log(self::size($a)), atan2($a[1], $a[0])]));
    }

    /**
     * @param  Point  $z
     * @return Point|null null donde no está definida
     */
    public static function call(string $name, array $z): ?array
    {
        [$x, $y] = $z;
        // sen(z) = −i·senh(i·z), y así las demás: basta con las hiperbólicas
        $turned = [-$y, $x];
        $back = fn (?array $w): ?array => $w === null ? null : [$w[1], -$w[0]];

        return match ($name) {
            'abs' => [self::size($z), 0.0],
            'exp' => self::exp($z),
            'ln' => self::ln($z),
            'log' => self::over(self::ln($z) ?? [NAN, NAN], [M_LN10, 0.0]),
            'sqrt' => self::sqrt($z),
            'sin' => [sin($x) * cosh($y), cos($x) * sinh($y)],
            'cos' => [cos($x) * cosh($y), -sin($x) * sinh($y)],
            'tan' => self::over([sin($x) * cosh($y), cos($x) * sinh($y)], [cos($x) * cosh($y), -sin($x) * sinh($y)]),
            'sinh' => [sinh($x) * cos($y), cosh($x) * sin($y)],
            'cosh' => [cosh($x) * cos($y), sinh($x) * sin($y)],
            'tanh' => self::over([sinh($x) * cos($y), cosh($x) * sin($y)], [cosh($x) * cos($y), sinh($x) * sin($y)]),
            'asinh' => self::asinh($z),
            'acosh' => self::acosh($z),
            'atanh' => self::atanh($z),
            'asin' => $back(self::asinh($turned)),
            'acos' => self::subtract([M_PI / 2, 0.0], $back(self::asinh($turned)) ?? [NAN, NAN]),
            'atan' => $back(self::atanh($turned)),
            default => null,
        };
    }

    /**
     * @param  Point  $z
     * @return Point
     */
    private static function exp(array $z): array
    {
        return $z[1] == 0.0 ? [exp($z[0]), 0.0] : [exp($z[0]) * cos($z[1]), exp($z[0]) * sin($z[1])];
    }

    /**
     * @param  Point  $z
     * @return Point|null
     */
    private static function ln(array $z): ?array
    {
        return self::size($z) == 0.0 ? null : [log(self::size($z)), atan2($z[1], $z[0])];
    }

    /**
     * @param  Point  $z
     * @return Point
     */
    private static function sqrt(array $z): array
    {
        [$x, $y] = $z;
        if ($y == 0.0) {
            return $x < 0 ? [0.0, sqrt(-$x)] : [sqrt($x), 0.0];
        }
        $real = sqrt((self::size($z) + $x) / 2);
        $other = sqrt((self::size($z) - $x) / 2);

        return [$real, $y < 0 ? -$other : $other];
    }

    /**
     * ln(z + √(z² + 1))
     *
     * @param  Point  $z
     * @return Point|null
     */
    private static function asinh(array $z): ?array
    {
        return $z[1] == 0.0 ? [asinh($z[0]), 0.0] : self::ln(self::add($z, self::sqrt(self::add(self::times($z, $z), [1.0, 0.0]))));
    }

    /**
     * ln(z + √(z + 1)·√(z − 1))
     *
     * @param  Point  $z
     * @return Point|null
     */
    private static function acosh(array $z): ?array
    {
        return self::ln(self::add($z, self::times(self::sqrt([$z[0] + 1, $z[1]]), self::sqrt([$z[0] - 1, $z[1]]))));
    }

    /**
     * (ln(1 + z) − ln(1 − z))/2
     *
     * @param  Point  $z
     * @return Point|null
     */
    private static function atanh(array $z): ?array
    {
        [$up, $down] = [self::ln([1 + $z[0], $z[1]]), self::ln([1 - $z[0], -$z[1]])];

        return $up === null || $down === null ? null : self::over(self::subtract($up, $down), [2.0, 0.0]);
    }
}
