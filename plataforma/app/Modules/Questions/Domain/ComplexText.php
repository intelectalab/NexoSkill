<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/** Números reales o complejos, como se escriben: 3, -1/2, sqrt(2), 1 + 2i, -3i. La «j» de los ingenieros vale lo mismo. */
final class ComplexText
{
    /**
     * Varios, separados por punto y coma. «-1 ± 2i» son dos.
     *
     * @param  array<string, float>  $values  las variables del docente
     * @return list<array{float, float}> parte real y parte imaginaria
     *
     * @throws FormulaError
     */
    public static function list(string $text, array $values = []): array
    {
        $out = [];
        foreach (preg_split('/;|\n|\s+(?:y|o)\s+/u', $text) ?: [] as $part) {
            if (trim($part) === '') {
                continue;
            }
            foreach (str_contains($part, '±') ? [str_replace('±', '+', $part), str_replace('±', '-', $part)] : [$part] as $one) {
                $out[] = self::one($one, $values);
            }
        }

        return $out;
    }

    /**
     * @param  array<string, float>  $values  las variables del docente
     * @return array{float, float}
     *
     * @throws FormulaError
     */
    public static function one(string $text, array $values = []): array
    {
        $sum = [0.0, 0.0];
        foreach (self::terms(trim(strtr($text, ['−' => '-', '–' => '-']))) as $term) {
            $count = preg_match_all('/(?<![A-Za-z])[ij](?![A-Za-z])/', $term, $found, PREG_OFFSET_CAPTURE);
            $at = $count === 1 ? $found[0][0][1] : 0;
            if ($count > 1 || ($count === 1 && (substr_count($term, '(', 0, $at) !== substr_count($term, ')', 0, $at)
                || str_ends_with(rtrim(substr($term, 0, $at)), '/') || str_starts_with(ltrim(substr($term, $at + 1)), '^')))) {
                throw new FormulaError('Escribe cada número como a + bi, por ejemplo 1 + 2i.');
            }
            $value = Formula::parse($count === 1 ? substr_replace($term, '(1)', $at, 1) : $term, array_keys($values))->value($values);
            if ($value === null) {
                throw new FormulaError('No se puede calcular.');
            }
            $sum[$count === 1 ? 1 : 0] += $value;
        }

        return $sum;
    }

    /** @param array{float, float} $number */
    public static function show(array $number): string
    {
        [$re, $im] = $number;
        if (abs($im) < 1e-9) {
            return Formula::show($re, 6);
        }
        $size = abs(abs($im) - 1) < 1e-9 ? '' : Formula::show(abs($im), 6);

        return abs($re) < 1e-9 ? ($im < 0 ? '-' : '')."{$size}i" : Formula::show($re, 6).($im < 0 ? ' - ' : ' + ')."{$size}i";
    }

    /**
     * Parte en los + y - que no están dentro de un paréntesis ni son el signo de un número.
     *
     * @return list<string>
     */
    private static function terms(string $text): array
    {
        [$out, $now, $depth] = [[], '', 0];
        foreach (str_split($text) as $char) {
            $depth += ['(' => 1, ')' => -1][$char] ?? 0;
            $before = substr(rtrim($now), -1);
            if ($depth === 0 && ($char === '+' || $char === '-') && $before !== '' && ! str_contains('*/^+-', $before)) {
                $out[] = $now;
                $now = '';
            }
            $now .= $char;
        }

        return [...$out, $now];
    }
}
