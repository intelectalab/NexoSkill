<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** El día de hoy donde está la institución. */
final class Calendar
{
    public function today(int $plusDays = 0): string
    {
        return $this->now()->addDays($plusDays)->toDateString();
    }

    /** El mismo día de cada mes; si ese mes no lo tiene, el último. */
    public function inMonths(int $months): string
    {
        return $this->now()->addMonthsNoOverflow($months)->toDateString();
    }

    /** Tantos meses después de un día, con la misma regla. */
    public function monthsAfter(string $day, int $months): string
    {
        return Carbon::parse($day)->addMonthsNoOverflow($months)->toDateString();
    }

    public function zone(): string
    {
        $zone = DB::table('tenant_settings')->value('timezone');

        return is_string($zone) ? $zone : 'America/Lima';
    }

    private function now(): Carbon
    {
        return Carbon::now($this->zone());
    }
}
