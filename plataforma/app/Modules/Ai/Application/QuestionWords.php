<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

/** Una pregunta de cualquier tipo, y lo que se respondió, en palabras. Lo que no es texto se omite: ni archivos ni direcciones. */
final class QuestionWords
{
    private const int LONGEST = 3000;

    /**
     * @param  array<string, mixed>  $prompt
     * @return array{string, string} lo que pregunta y lo que respondió
     */
    public static function of(array $prompt, mixed $response): array
    {
        $names = self::names($prompt);
        $stem = is_string($prompt['stem'] ?? null) ? $prompt['stem'] : '';
        unset($prompt['stem']);

        return [self::cut(trim($stem."\n".implode("\n", array_unique(self::words($prompt, null))))), self::cut(implode('; ', self::words($response, $names)))];
    }

    /**
     * Cómo se lee cada opción: las respuestas solo traen su id.
     *
     * @return array<string, string>
     */
    private static function names(mixed $value): array
    {
        if (! is_array($value)) {
            return [];
        }
        $names = [];
        $text = $value['text'] ?? $value['label'] ?? $value['name'] ?? null;
        if (is_string($value['id'] ?? null) && is_string($text)) {
            $names[$value['id']] = $text;
        }
        foreach ($value as $inside) {
            $names += self::names($inside);
        }

        return $names;
    }

    /**
     * @param  array<string, string>|null  $names  nulo: es lo que se pregunta, no lo que respondió
     * @return list<string>
     */
    private static function words(mixed $value, ?array $names): array
    {
        if (is_array($value)) {
            $found = [];
            foreach ($value as $key => $inside) {
                // Lo que se empareja viene como «esta» => «con esta»
                $pair = is_string($key) && isset($names[$key]) ? $names[$key].': ' : '';
                $inner = in_array($key, ['id', 'image', 'audio', 'video', 'file', 'url', 'src', 'recording', 'seed'], true) && $names === null ? [] : self::words($inside, $names);
                $found = [...$found, ...($pair === '' ? $inner : [$pair.implode(', ', $inner)])];
            }

            return $found;
        }
        if (is_int($value) || is_float($value)) {
            // En lo que se pregunta, los números sueltos son medidas de la pantalla
            return $names === null ? [] : [(string) $value];
        }
        if (! is_string($value) || trim($value) === '') {
            return [];
        }
        $said = $names[$value] ?? $value;

        return preg_match('#^(?:https?:|/|data:|blob:)|^[0-9a-f]{8}-[0-9a-f]{4}-#i', $said) === 1 ? [] : [$said];
    }

    private static function cut(string $text): string
    {
        return mb_substr($text, 0, self::LONGEST);
    }
}
