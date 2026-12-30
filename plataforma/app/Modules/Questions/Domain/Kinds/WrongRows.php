<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Kinds;

use App\Modules\Questions\Domain\ErrorKey;
use App\Modules\Questions\Domain\Formula;
use App\Modules\Questions\Domain\Variants;

/**
 * Los errores típicos que escribe el docente: hasta 5 respuestas equivocadas y qué decirle a quien cae en una.
 * Es opcional: sin ninguno no se guarda nada, así una pregunta de antes y una nueva sin tocar son la misma. Va junto a Common.
 */
trait WrongRows
{
    private const array WRONG_RULES = [
        'wrong' => ['nullable', 'array', 'list', 'max:5'],
        'wrong.*.formula' => ['required', 'string', 'max:200'],
        'wrong.*.message' => ['required', 'string', 'max:500'],
    ];

    private const array WRONG_MESSAGES = [
        'wrong.*' => 'Agrega hasta 5 errores.',
        'wrong.*.formula.*' => 'Escribe la respuesta equivocada.',
        'wrong.*.message.*' => 'Escribe qué hizo mal, de hasta 500 letras.',
    ];

    /**
     * Lo mismo dentro de una lista, como «stages.*.».
     *
     * @template T
     *
     * @param  array<string, T>  $list
     * @return array<string, T>
     */
    private static function inside(string $at, array $list): array
    {
        return array_combine(array_map(fn (string $k): string => $at.$k, array_keys($list)), $list);
    }

    /**
     * @param  array<string, mixed>  $clean
     * @param  list<array<string, float>>  $rows  los valores de cada versión
     * @param  string  $part  el identificador de la etapa o el inciso
     * @return array{array{errors?: non-empty-list<string>}, array<string, string>} lo que se guarda en secreto y los mensajes
     */
    private static function wrongRows(array $clean, array $rows, string $at = '', string $part = ''): array
    {
        [$errors, $messages] = [[], []];
        foreach (array_values($clean['wrong'] ?? []) as $i => $row) {
            $problem = Variants::problem($row['message'], $rows);
            if ($problem !== null) {
                self::fail("{$at}wrong.$i.message", $problem);
            }
            $errors[] = trim($row['formula']);
            $messages[ErrorKey::of($i, $part)] = self::text($row['message']);
        }

        return [$errors === [] ? [] : ['errors' => $errors], $messages];
    }

    /**
     * @param  array<string, mixed>  $secret
     * @param  array<string, string>  $feedback
     * @return array{wrong?: list<array{formula: string, message: string}>}
     */
    private static function wrongForm(array $secret, array $feedback, string $part = ''): array
    {
        $out = [];
        foreach (array_values($secret['errors'] ?? []) as $i => $formula) {
            $out[] = ['formula' => $formula, 'message' => $feedback[ErrorKey::of($i, $part)] ?? ''];
        }

        return $out === [] ? [] : ['wrong' => $out];
    }

    /** Un error que vale lo mismo que la respuesta le diría que se equivocó a quien acertó. */
    private static function isRight(string $field, int $versions = 1): never
    {
        self::fail($field, $versions === 1 ? 'Vale lo mismo que la respuesta correcta.' : 'Con algunos valores vale lo mismo que la respuesta correcta. Cámbialo o agrega una condición.');
    }

    /**
     * Las equivocaciones que son un número: se calculan en todas las versiones. Va junto a Formulas.
     *
     * @param  array{errors?: non-empty-list<string>}  $own
     * @param  list<string>  $names
     * @param  list<array<string, float>>  $rows
     * @param  \Closure(float, int): bool  $isRight  si en esa versión vale lo mismo que la correcta
     */
    private static function keepWrong(array $own, array $names, array $rows, \Closure $isRight, string $at = ''): void
    {
        foreach ($own['errors'] ?? [] as $i => $text) {
            foreach (self::results($text, $names, $rows, "{$at}wrong.$i.formula") as $n => $value) {
                if ($isRight($value, $n)) {
                    self::isRight("{$at}wrong.$i.formula", count($rows));
                }
            }
        }
    }

    /**
     * El primer error en que cae.
     *
     * @param  array<string, mixed>  $secret
     * @param  \Closure(string): bool  $isIt
     * @return list<string>
     */
    private static function firstWrong(array $secret, \Closure $isIt, string $part = ''): array
    {
        $at = array_find_key($secret['errors'] ?? [], fn (string $text): bool => $isIt($text));

        return $at === null ? [] : [ErrorKey::of((int) $at, $part)];
    }

    /** @param array<string, float> $values */
    private static function wrongValue(string $text, array $values): ?float
    {
        return Formula::parse($text, array_map(strval(...), array_keys($values)))->value($values);
    }
}
