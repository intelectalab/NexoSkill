<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\InvalidResponse;
use Illuminate\Validation\ValidationException;

/** Lo que se repite entre los tipos. */
trait Common
{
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
     * @param  array<string, mixed>  $content
     * @param  array<string, mixed>  $rules
     * @param  array<string, string>  $messages
     * @return array<string, mixed>
     */
    private static function check(array $content, array $rules, array $messages): array
    {
        $prefix = fn (array $list): array => array_combine(array_map(fn (string $k): string => "content.$k", array_keys($list)), $list);
        $clean = validator(['content' => $content], ['content' => ['required', 'array'], ...$prefix($rules)], $prefix($messages))->validate();

        return array_map(self::ordered(...), $clean['content']);
    }

    /** Laravel arma lo validado regla por regla: si a una fila le falta un campo opcional, puede quedar después de otra. */
    private static function ordered(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }
        if (is_int(array_key_first($value))) {
            ksort($value);
        }

        return array_map(self::ordered(...), $value);
    }

    private static function fail(string $field, string $message): never
    {
        throw ValidationException::withMessages(["content.$field" => $message]);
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
        $parts = preg_split('/\[([^\[\]]*)\]/u', trim($text), flags: PREG_SPLIT_DELIM_CAPTURE) ?: [];

        foreach ($parts as $i => $part) {
            if ($i % 2 === 0 && preg_match('/[\[\]]/', $part) === 1) {
                self::fail($field, 'Hay un corchete sin su pareja. Cada uno va así: [palabra].');
            }
            if ($i % 2 === 1 && (trim($part) === '' || mb_strlen(trim($part)) > 80)) {
                self::fail($field, 'Cada par de corchetes lleva una palabra dentro, de hasta 80 letras: [palabra].');
            }
        }

        return $parts;
    }

    private static function text(mixed $value): string
    {
        return is_string($value) ? trim($value) : '';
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
