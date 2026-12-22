<?php

declare(strict_types=1);

namespace App\Shared\Security;

/** Las contraseñas que cualquiera prueba primero. El límite de intentos es por cuenta, así que contra ellas no alcanza. */
final class WeakPassword
{
    private const array COMMON = ['password', 'password1', 'passw0rd', 'contraseña', 'contrasena', 'contraseña1', 'contrasena1', 'qwertyui', 'qwertyuiop', 'asdfghjk', 'asdfghjkl', 'qwerty123',
        '1q2w3e4r', '1qaz2wsx', 'iloveyou', 'princesa', 'teamo123', 'colegio1', 'colegio123', 'alumno123', 'docente123', 'admin123', 'administrador', 'nexoskill', 'nexoskill1', 'bienvenido', 'peru2026', 'futbol123'];

    /** @param  list<string|null>  $known  lo que otros saben de esa persona: su código, su correo, su nombre */
    public static function is(string $password, array $known = []): bool
    {
        $text = mb_strtolower(trim($password));
        foreach ($known as $value) {
            $value = mb_strtolower($value ?? '');
            if ($value !== '' && ($text === $value || $text === explode('@', $value)[0])) {
                return true;
            }
        }

        return in_array($text, self::COMMON, true)
            // aaaaaaaa, 12121212, abcabcabc
            || preg_match('/^(.{1,4})\1+$/u', $text) === 1
            || str_contains('01234567890123456789', $text) || str_contains('98765432109876543210', $text)
            || str_contains('abcdefghijklmnopqrstuvwxyz', $text);
    }
}
