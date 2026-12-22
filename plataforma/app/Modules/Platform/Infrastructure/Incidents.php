<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use Illuminate\Support\Facades\Cache;

/** Cuántas veces falló algo en los últimos minutos. El detalle está en el registro del servidor. */
final class Incidents
{
    public const string ERRORS = 'errors';

    public const string SLOW = 'slow';

    public const string JOBS = 'jobs';

    private const int BUCKET = 300;

    public static function add(string $kind): void
    {
        $key = self::key($kind, 0);
        Cache::add($key, 0, self::BUCKET * 3);
        Cache::increment($key);
    }

    /** Los últimos 5 a 10 minutos. */
    public static function recent(string $kind): int
    {
        $count = 0;
        foreach ([0, 1] as $ago) {
            $value = Cache::get(self::key($kind, $ago), 0);
            $count += is_numeric($value) ? (int) $value : 0;
        }

        return $count;
    }

    private static function key(string $kind, int $ago): string
    {
        return "platform:incidents:$kind:".(intdiv(now()->getTimestamp(), self::BUCKET) - $ago);
    }
}
