<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Un número como lo escribe una persona: 3.5 · 3,5 · 3/4 · 6.02e23 · 6,02 × 10^23 · 1 500 · 1,234.5
 * «1,500» se puede leer de dos formas. A un alumno se le aceptan las dos: marcarle mal un acierto es peor.
 */
final class NumberText
{
    private const string PLAIN = '[+-]?(?:\d+(?:[.,]\d+)*|[.,]\d+)';

    /** @return list<float> cada forma de leerlo; vacío si no es un número */
    public static function readings(string $text): array
    {
        $text = str_replace(['−', '–', '×', '·', '⋅', '*', "\u{00A0}", "\u{202F}"], ['-', '-', 'x', 'x', 'x', 'x', ' ', ' '], trim($text));
        $text = (string) preg_replace('/(?<=\d) (?=\d{3}(?!\d))/', '', $text);
        $text = (string) preg_replace('/\s+/', '', $text);

        if (preg_match('~^('.self::PLAIN.')/(\+?(?:\d+(?:[.,]\d+)*))$~', $text, $m) === 1) {
            $out = [];
            foreach (self::plain($m[1]) as $a) {
                foreach (self::plain($m[2]) as $b) {
                    if ($b != 0.0) {
                        $out[] = $a / $b;
                    }
                }
            }

            return $out;
        }

        if (preg_match('/^('.self::PLAIN.')(?:(?:e|x10\^?)\(?([+-]?\d{1,3})\)?)?$/i', $text, $m) !== 1) {
            return [];
        }

        $power = 10 ** (int) ($m[2] ?? 0);

        return array_values(array_filter(array_map(fn (float $n): float => $n * $power, self::plain($m[1])), is_finite(...)));
    }

    /**
     * Un número escrito por el docente, que tiene que leerse de una sola forma. El punto es decimal.
     */
    public static function exact(string $text): ?float
    {
        $readings = self::readings($text);

        if (count($readings) > 1 && ! str_contains($text, ',') && substr_count($text, '.') === 1) {
            return $readings[0];
        }

        return count($readings) === 1 ? $readings[0] : null;
    }

    public static function isAmbiguous(string $text): bool
    {
        return count(self::readings($text)) > 1 && self::exact($text) === null;
    }

    /** @return list<float> primero la lectura con decimales */
    private static function plain(string $text): array
    {
        $dots = substr_count($text, '.');
        $commas = substr_count($text, ',');

        // Los dos signos: el último separa los decimales. 1,234.5 y 1.234,5
        if ($dots > 0 && $commas > 0) {
            [$thousands, $decimal] = strrpos($text, '.') > strrpos($text, ',') ? [',', '.'] : ['.', ','];
            $grouped = '/^[+-]?\d{1,3}(?:'.preg_quote($thousands).'\d{3})+'.preg_quote($decimal).'\d+$/';

            return preg_match($grouped, $text) === 1 ? [(float) str_replace([$thousands, $decimal], ['', '.'], $text)] : [];
        }

        $isGrouped = preg_match('/^[+-]?[1-9]\d{0,2}(?:[.,]\d{3})+$/', $text) === 1;
        $whole = (float) str_replace(['.', ','], '', $text);

        if ($dots + $commas > 1) {
            return $isGrouped ? [$whole] : [];
        }

        $number = (float) str_replace(',', '.', $text);

        return $isGrouped ? [$number, $whole] : [$number];
    }
}
