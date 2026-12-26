<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use Carbon\CarbonImmutable;

/** Escribe el formato que leen Google, Outlook y Apple (RFC 5545). Sin indicaciones, notas ni montos. */
final class CalendarFile
{
    private const array BEFORE = ['OPENS' => 'Se abre: ', 'CLOSES' => 'Se cierra: ', 'DUE' => 'Se entrega: ', 'CLASS' => 'Clase: '];

    /** @param list<array<string, mixed>> $entries los de Calendar */
    public static function write(array $entries, string $home): string
    {
        $lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NexoSkill//Calendario//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:NexoSkill', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
        foreach ($entries as $e) {
            if ($e['draft']) {
                continue;
            }
            $at = CarbonImmutable::parse($e['at']);
            $host = (string) parse_url($home, PHP_URL_HOST);
            $lines = [...$lines, 'BEGIN:VEVENT', "UID:{$e['id']}@$host", 'DTSTAMP:'.self::utc(CarbonImmutable::now()),
                $e['all_day'] ? 'DTSTART;VALUE=DATE:'.$at->format('Ymd') : 'DTSTART:'.self::utc($at),
                $e['all_day'] ? 'DTEND;VALUE=DATE:'.$at->addDay()->format('Ymd') : 'DTEND:'.self::utc($at->addMinutes($e['minutes'] ?? 0)),
                'SUMMARY:'.self::text((self::BEFORE[$e['kind']] ?? '').$e['title']),
                'DESCRIPTION:'.self::text($e['course']['title'] ?? ''),
                'URL:'.$home.($e['path'] ?? '/calendario'), 'STATUS:'.($e['cancelled'] ? 'CANCELLED' : 'CONFIRMED'), 'END:VEVENT'];
        }
        $lines[] = 'END:VCALENDAR';

        return implode("\r\n", array_map(self::fold(...), $lines))."\r\n";
    }

    private static function utc(CarbonImmutable $at): string
    {
        return $at->utc()->format('Ymd\THis\Z');
    }

    private static function text(string $text): string
    {
        return str_replace(['\\', ';', ',', "\r\n", "\n", "\r"], ['\\\\', '\;', '\,', '\n', '\n', ''], $text);
    }

    /** Ninguna línea pasa de 75 bytes; no se parte una letra por la mitad. */
    private static function fold(string $line): string
    {
        $parts = [];
        while (strlen($line) > 73) {
            $piece = mb_strcut($line, 0, 73, 'UTF-8');
            $parts[] = $piece;
            $line = substr($line, strlen($piece));
        }

        return implode("\r\n ", [...$parts, $line]);
    }
}
