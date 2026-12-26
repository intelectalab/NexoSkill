<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Lo común al revisar lo que arma el docente: errores junto a su campo y filas que conservan su identificador. */
final class FormRows
{
    /** @param array<string, mixed> $clean */
    public static function text(array $clean): string
    {
        return trim((string) ($clean['text'] ?? ''));
    }

    /**
     * @param  array<array-key, array<string, mixed>>  $rows
     * @param  array<array-key, array<string, mixed>>  $sent  las que llegan con su id: a esas no se les quita por el texto
     * @return array<string, string|null> texto por id
     */
    public static function known(array $rows, string $text, array $sent): array
    {
        $texts = array_map(fn (mixed $t): string => mb_strtolower((string) $t), array_column($rows, $text, 'id'));

        return array_replace($texts, array_fill_keys(array_intersect(array_keys($texts), array_column($sent, 'id')), null));
    }

    /**
     * El que ya tenía, o el de una fila guardada con el mismo texto. Cada uno se usa una vez.
     *
     * @param  array<string, mixed>  $row
     * @param  array<string, string|null>  $known
     */
    public static function id(array $row, array &$known, string $text): string
    {
        $id = $row['id'] ?? null;
        if (! is_string($id) || ! array_key_exists($id, $known)) {
            $id = array_search(mb_strtolower(trim((string) ($row[$text] ?? ''))), $known, true);
        }
        if ($id === false) {
            return (string) Str::uuid();
        }
        unset($known[$id]);

        return $id;
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array<string, mixed>  $rules
     * @param  array<string, string>  $messages
     * @return array<string, mixed>
     */
    public static function validate(array $data, array $rules, array $messages): array
    {
        $validator = validator($data, $rules, [...$messages, 'text.max' => 'Hasta 5000 letras.']);
        if ($validator->fails()) {
            // El formulario del curso los muestra junto a los demás
            throw ValidationException::withMessages(collect($validator->errors()->messages())->mapWithKeys(fn (array $m, string $field): array => ["shared.$field" => $m])->all());
        }

        /** @var array<string, mixed> */
        return self::inOrder($validator->validated());
    }

    /**
     * Laravel arma lo validado regla por regla: una fila sin id quedaría después de las que sí lo traen.
     *
     * @param  array<array-key, mixed>  $data
     * @return array<array-key, mixed>
     */
    private static function inOrder(array $data): array
    {
        if (array_filter(array_keys($data), is_string(...)) === []) {
            ksort($data);
        }

        return array_map(fn (mixed $v): mixed => is_array($v) ? self::inOrder($v) : $v, $data);
    }
}
