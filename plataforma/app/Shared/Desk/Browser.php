<?php

declare(strict_types=1);

namespace App\Shared\Desk;

/** «Chrome en Android»: lo que ayuda a repetir un problema, y nada que identifique al equipo de nadie. */
final class Browser
{
    private const array NAMES = ['Edg' => 'Edge', 'OPR' => 'Opera', 'SamsungBrowser' => 'Samsung Internet', 'Firefox' => 'Firefox', 'FxiOS' => 'Firefox', 'CriOS' => 'Chrome', 'Chrome' => 'Chrome', 'Safari' => 'Safari'];

    private const array SYSTEMS = ['Android' => 'Android', 'iPhone' => 'iPhone', 'iPad' => 'iPad', 'Windows' => 'Windows', 'CrOS' => 'Chromebook', 'Macintosh' => 'Mac', 'Linux' => 'Linux'];

    public static function name(?string $agent): ?string
    {
        $found = array_map(function (array $names) use ($agent): ?string {
            foreach ($names as $sign => $name) {
                if (str_contains((string) $agent, $sign)) {
                    return $name;
                }
            }

            return null;
        }, [self::NAMES, self::SYSTEMS]);

        return implode(' en ', array_filter($found)) ?: null;
    }
}
