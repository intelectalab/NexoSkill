<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\Complex;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\FormulaError;
use App\Modules\Questions\Domain\InvalidResponse;
use App\Modules\Questions\Domain\LatexToLine;

/** Las fórmulas que escriben el docente y el alumno. Va junto a Common. */
trait Formulas
{
    /**
     * Una fórmula del docente que da un número en todas las variantes.
     *
     * @param  list<string>  $names
     * @param  list<array<string, float>>  $rows
     * @return list<float>
     */
    private static function results(string $text, array $names, array $rows, string $field): array
    {
        return array_map(fn (array $v): float => $v[0], self::calculated($text, $names, $rows, $field, false));
    }

    /**
     * Lo mismo con números complejos.
     *
     * @param  list<string>  $names
     * @param  list<array<string, float>>  $rows
     * @return list<array{float, float}>
     */
    private static function complexResults(string $text, array $names, array $rows, string $field): array
    {
        return self::calculated($text, $names, $rows, $field, true);
    }

    /**
     * @param  list<string>  $names
     * @param  list<array<string, float>>  $rows
     * @return list<array{float, float}>
     */
    private static function calculated(string $text, array $names, array $rows, string $field, bool $complex): array
    {
        try {
            $formula = Formula::parse($text, $names, $complex);
        } catch (FormulaError $e) {
            self::fail($field, $e->getMessage().($names === [] ? '' : ' Puedes usar: '.implode(', ', $names).'.'));
        }
        $out = [];
        foreach ($rows as $row) {
            $real = $complex ? null : $formula->value($row);
            $value = $complex ? $formula->complex($row) : ($real === null ? null : [$real, 0.0]);
            if ($value === null || Complex::size($value) > 1e15) {
                $with = implode(', ', array_map(fn (string $k, float $v): string => "$k = ".Formula::show($v), array_keys($row), $row));
                self::fail($field, 'No se puede calcular'.($with === '' ? '.' : " con $with. Agrega una condición que lo evite."));
            }
            $out[] = $value;
        }

        return $out;
    }

    /**
     * Las letras de una fórmula del docente que no son variables: las que escribirá el alumno.
     *
     * @param  list<string>  $variables
     * @return list<string>
     */
    private static function lettersOf(string $text, array $variables, string $field, bool $imaginary = false): array
    {
        try {
            $letters = Formula::parse($text, imaginary: $imaginary)->letters();
            // Con los nombres ya declarados, para que «a1» se lea como una sola
            Formula::parse($text, [...$letters, ...$variables], $imaginary);
        } catch (FormulaError $e) {
            self::fail($field, $e->getMessage());
        }
        $letters = Formula::parse($text, [...$letters, ...$variables], $imaginary)->letters();

        return array_values(array_diff($letters, $variables));
    }

    /**
     * Con números complejos, la «i» y la «j» ya tienen dueño.
     *
     * @param  list<array{name: string, from: float, to: float, step: float}>  $variables
     */
    private static function keepImaginary(array $variables): void
    {
        foreach ($variables as $i => $v) {
            if (in_array($v['name'], Formula::IMAGINARY, true)) {
                self::fail("variables.$i.name", 'Aquí «i» y «j» son la unidad imaginaria. Usa otra letra.');
            }
        }
    }

    /** @param array<string, mixed> $response */
    private static function readFormula(array $response, string $key = 'text'): ?string
    {
        $text = self::asLine($response[$key] ?? null);
        if ($text === null || $text === '') {
            return null;
        }
        if (! is_string($text) || mb_strlen($text) > 200) {
            throw InvalidResponse::foreign();
        }

        return trim($text) === '' ? null : trim($text);
    }

    /** Lo escrito en el editor visual llega como LaTeX, entre \( y \). Desde aquí es la escritura en línea de siempre. */
    private static function asLine(mixed $text): mixed
    {
        if (! is_string($text) || preg_match('/^\\\\\((.*)\\\\\)$/su', $text, $m) !== 1) {
            return $text;
        }

        return LatexToLine::sentence($m[1]) ?? throw new InvalidResponse('No entendemos esa fórmula. No gastaste el intento.');
    }
}
