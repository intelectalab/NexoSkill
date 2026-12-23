<?php

declare(strict_types=1);

namespace App\Modules\Sales\Domain;

/** Las cuentas se hacen en céntimos enteros: con decimales se pierden. */
final class Money
{
    public static function cents(string $amount): int
    {
        [$soles, $cents] = [...explode('.', $amount), ''];

        return (int) $soles * 100 + (int) str_pad(substr($cents, 0, 2), 2, '0');
    }

    public static function text(int $cents): string
    {
        return sprintf('%d.%02d', intdiv($cents, 100), $cents % 100);
    }

    public static function percent(int $cents, int $percent): int
    {
        return intdiv($cents * $percent + 50, 100);
    }

    /**
     * En partes iguales. Los céntimos que sobran van en la última.
     *
     * @return non-empty-list<int>
     */
    public static function split(int $cents, int $parts): array
    {
        $each = intdiv($cents, max(1, $parts));

        return [...array_fill(0, max(1, $parts) - 1, $each), $cents - $each * (max(1, $parts) - 1)];
    }
}
