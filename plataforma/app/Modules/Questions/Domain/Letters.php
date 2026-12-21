<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/** Una palabra como va en una cuadrícula: en mayúsculas y sin tildes, pero con su eñe. */
final class Letters
{
    /** @return list<string> */
    public static function of(string $word): array
    {
        return mb_str_split(mb_strtoupper(PlainText::fold($word, false, false)));
    }

    public static function join(string $word): string
    {
        return implode('', self::of($word));
    }

    /** Regla para el validador: solo letras, sin espacios. */
    public static function rule(int $min, int $max): string
    {
        return "regex:/^\s*\p{L}{{$min},{$max}}\s*$/u";
    }
}
