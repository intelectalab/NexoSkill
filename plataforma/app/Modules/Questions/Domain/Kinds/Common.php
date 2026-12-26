<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\InvalidResponse;

/** Lo que se repite entre los tipos. */
trait Common
{
    use Checks;

    /** @return list<string> */
    public function mistakes(array $secret, array $response): array
    {
        return [];
    }

    public function tries(array $prompt): int
    {
        return 2;
    }

    /**
     * Dos fichas iguales no se distinguen en pantalla.
     *
     * @param  list<string>  $texts
     */
    private static function distinct(array $texts, string $field, string $message): void
    {
        foreach ($texts as $i => $text) {
            if (array_search($text, $texts, true) !== $i) {
                self::fail(sprintf($field, $i), $message);
            }
        }
    }

    /**
     * Parte un texto en sus corchetes: lo que está fuera queda en los lugares pares y lo de dentro, en los impares.
     *
     * @return list<string>
     */
    private static function brackets(string $text, string $field): array
    {
        // Los corchetes de una fórmula, como \sqrt[3]{x}, no son espacios para completar
        $text = FormulaText::inside($text, fn (string $latex): string => strtr($latex, ['[' => "\u{E010}", ']' => "\u{E011}"]));
        $parts = preg_split('/\[([^\[\]]*)\]/u', trim($text), flags: PREG_SPLIT_DELIM_CAPTURE) ?: [];

        foreach ($parts as $i => $part) {
            if ($i % 2 === 0 && preg_match('/[\[\]]/', $part) === 1) {
                self::fail($field, 'Hay un corchete sin su pareja. Cada uno va así: [palabra].');
            }
            if ($i % 2 === 1 && (trim($part) === '' || mb_strlen(trim($part)) > 80)) {
                self::fail($field, 'Cada par de corchetes lleva una palabra dentro, de hasta 80 letras: [palabra].');
            }
        }

        return array_map(fn (string $part): string => strtr($part, ["\u{E010}" => '[', "\u{E011}" => ']']), $parts);
    }

    /**
     * @param  list<array{id: string, ...}>  $rows
     * @return list<string>
     */
    private static function idsOf(array $rows): array
    {
        return array_column($rows, 'id');
    }

    /**
     * Un mapa de identificador a identificador, como lo envían «relacionar» y «completar».
     *
     * @param  list<string>  $keys
     * @param  list<string>  $values
     * @return array<string, string>|null
     */
    private static function readMap(mixed $map, array $keys, array $values): ?array
    {
        if ($map === null || $map === []) {
            return null;
        }
        if (! is_array($map)) {
            throw InvalidResponse::foreign();
        }

        $clean = [];
        foreach ($map as $key => $value) {
            // Una ficha está en un solo lugar
            if (! in_array($key, $keys, true) || ! in_array($value, $values, true) || in_array($value, $clean, true)) {
                throw InvalidResponse::foreign();
            }
            $clean[$key] = $value;
        }

        return $clean;
    }

    /**
     * Aciertos entre espacios. Dos fichas con el mismo texto valen lo mismo.
     *
     * @param  array<string, string>  $expected
     * @param  array<string, string>  $given
     * @param  list<array{id: string, text: string}>  $chips
     */
    private static function mapScore(array $expected, array $given, array $chips): float
    {
        $texts = array_column($chips, 'text', 'id');
        $hits = count(array_filter($expected, fn (string $chip, string $slot): bool => isset($given[$slot]) && $texts[$given[$slot]] === $texts[$chip], ARRAY_FILTER_USE_BOTH));

        return $hits / count($expected);
    }
}
