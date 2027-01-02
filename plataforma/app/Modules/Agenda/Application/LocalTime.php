<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** El día y la hora de la institución: los del teléfono de cada quien pueden estar mal. */
final class LocalTime
{
    public static function zone(): string
    {
        return (string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima');
    }

    public static function today(): string
    {
        return now()->setTimezone(self::zone())->toDateString();
    }

    /** «2027-01-05» y «19:00» en la institución, como momento exacto. */
    public static function moment(string $date, string $time): Carbon
    {
        return Carbon::parse("$date $time", self::zone())->utc();
    }
}
