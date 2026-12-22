<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use Illuminate\Validation\ValidationException;

/** Comprobar lo que envió un formulario y decir en qué campo está el problema. */
trait Checks
{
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

    private static function text(mixed $value): string
    {
        return is_string($value) ? trim($value) : '';
    }
}
