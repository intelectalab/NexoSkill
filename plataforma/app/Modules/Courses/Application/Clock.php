<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Domain\CourseDates;
use Illuminate\Support\Facades\DB;
use stdClass;

/** El día donde está la institución. */
final class Clock
{
    public function zone(): string
    {
        $zone = DB::table('tenant_settings')->value('timezone');

        return is_string($zone) ? $zone : 'America/Lima';
    }

    public function today(): string
    {
        return now($this->zone())->toDateString();
    }

    public function dates(stdClass $row): CourseDates
    {
        return CourseDates::of($row, $this->today(), $this->zone());
    }
}
