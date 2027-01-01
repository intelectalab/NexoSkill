<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain;

use Illuminate\Support\Str;

/** ¿Dos nombres son casi el mismo? «Exxcel» y «Excel», o «Fisica» y «Física». «Inglés 1» e «Inglés 2» no: el número los distingue. */
final class AlikeNames
{
    public static function are(string $a, string $b): bool
    {
        [$a, $b] = [self::plain($a), self::plain($b)];
        if ($a === '' || $b === '') {
            return false;
        }
        [$one, $two] = [explode(' ', $a), explode(' ', $b)];
        if (implode('', $one) === implode('', $two)) {
            return true;
        }
        if (count($one) !== count($two)) {
            return false;
        }
        foreach ($one as $i => $word) {
            if ($word !== $two[$i] && ! self::typo($word, $two[$i])) {
                return false;
            }
        }

        return true;
    }

    /** Una letra de más, de menos, cambiada o dos en desorden; en una palabra larga, hasta dos. En una corta sería otra palabra. */
    private static function typo(string $a, string $b): bool
    {
        $short = min(strlen($a), strlen($b));
        if ($short < 4 || preg_replace('/\D/', '', $a) !== preg_replace('/\D/', '', $b)) {
            return false;
        }

        return self::distance($a, $b) <= ($short < 8 ? 1 : 2);
    }

    /** Cuántos cambios hay de una a otra. Dos letras vecinas en desorden cuentan como uno. */
    private static function distance(string $a, string $b): int
    {
        $rows = [range(0, strlen($b))];
        for ($i = 1; $i <= strlen($a); $i++) {
            $rows[$i][0] = $i;
            for ($j = 1; $j <= strlen($b); $j++) {
                $same = $a[$i - 1] === $b[$j - 1] ? 0 : 1;
                $rows[$i][$j] = min($rows[$i - 1][$j] + 1, $rows[$i][$j - 1] + 1, $rows[$i - 1][$j - 1] + $same);
                if ($i > 1 && $j > 1 && $a[$i - 1] === $b[$j - 2] && $a[$i - 2] === $b[$j - 1]) {
                    $rows[$i][$j] = min($rows[$i][$j], $rows[$i - 2][$j - 2] + 1);
                }
            }
        }

        return $rows[strlen($a)][strlen($b)];
    }

    /** Sin tildes, mayúsculas ni signos. */
    private static function plain(string $name): string
    {
        return trim((string) preg_replace('/[^a-z0-9]+/', ' ', strtolower(Str::ascii($name))));
    }
}
