<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain;

/**
 * Con qué clave se guarda el mensaje de un error típico: «w0», o «xabcde:w0» si es de una etapa o un inciso.
 * Estos mensajes esperan a que la pregunta se cierre: antes dirían dónde está el error.
 */
final class ErrorKey
{
    private const string FORM = '/^(?:(\w+):)?w\d+$/';

    public static function of(int $at, string $part = ''): string
    {
        return ($part === '' ? '' : "$part:")."w$at";
    }

    public static function waits(string $key): bool
    {
        return preg_match(self::FORM, $key) === 1;
    }

    /** La etapa o el inciso donde se muestra, si es de uno. */
    public static function part(string $key): ?string
    {
        return preg_match(self::FORM, $key, $m) === 1 ? $m[1] ?? null : null;
    }
}
