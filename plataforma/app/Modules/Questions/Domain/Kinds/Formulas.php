<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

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
        try {
            $formula = Formula::parse($text, $names);
        } catch (FormulaError $e) {
            self::fail($field, $e->getMessage().($names === [] ? '' : ' Puedes usar: '.implode(', ', $names).'.'));
        }
        $out = [];
        foreach ($rows as $row) {
            $value = $formula->value($row);
            if ($value === null || abs($value) > 1e15) {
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
    private static function lettersOf(string $text, array $variables, string $field): array
    {
        try {
            $letters = Formula::parse($text)->letters();
            // Con los nombres ya declarados, para que «a1» se lea como una sola
            Formula::parse($text, [...$letters, ...$variables]);
        } catch (FormulaError $e) {
            self::fail($field, $e->getMessage());
        }
        $letters = Formula::parse($text, [...$letters, ...$variables])->letters();

        return array_values(array_diff($letters, $variables));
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
