<?php

declare(strict_types=1);

namespace App\Modules\Notices\Domain;

use DateTimeImmutable;

/**
 * Cuándo toca avisar de un cierre. A una hora en que se lea: lo que caería de noche se adelanta a la tarde de ese
 * día. Si el servidor estuvo caído o se publicó tarde, sale solo el aviso que todavía sirve.
 */
final readonly class ReminderMoments
{
    public const int FROM = 8;

    public const int UNTIL = 18;

    /**
     * @param  DateTimeImmutable  $due  en la hora de la institución
     * @param  list<int>  $hours  cuántas horas antes
     * @return array{hours: int, ripe: bool, last: bool}|null null: hoy no hay nada que avisar. «ripe»: ya es hora; si no, es más tarde hoy
     */
    public static function today(DateTimeImmutable $due, DateTimeImmutable $now, array $hours): ?array
    {
        if ($due <= $now) {
            return null;
        }
        $now = $now->setTimezone($due->getTimezone());
        rsort($hours);
        $found = null;
        foreach ($hours as $i => $h) {
            $at = self::readable($due->modify("-$h hours"));
            if ($at->format('Y-m-d') > $now->format('Y-m-d')) {
                break;
            }
            $next = isset($hours[$i + 1]) ? self::readable($due->modify("-{$hours[$i + 1]} hours")) : null;
            // Pasada la mitad del camino al siguiente, este ya no aporta: se espera al otro
            if ($next === null || $now->getTimestamp() < ($at->getTimestamp() + $next->getTimestamp()) / 2) {
                $found = ['hours' => $h, 'ripe' => $at <= $now, 'last' => $next === null];
            }
        }

        return $found;
    }

    /** De noche no se manda nada que pueda esperar. */
    public static function isDaytime(DateTimeImmutable $now): bool
    {
        return (int) $now->format('G') >= self::FROM && (int) $now->format('G') < 20;
    }

    private static function readable(DateTimeImmutable $at): DateTimeImmutable
    {
        $hour = (int) $at->format('G');

        return match (true) {
            $hour < self::FROM => $at->setTime(self::FROM, 0),
            $hour >= self::UNTIL => $at->setTime(self::UNTIL, 0),
            default => $at,
        };
    }
}
