<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Application;

use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\Level;
use Illuminate\Support\Facades\DB;

final class UsedFeatures implements Features
{
    public function sells(): bool
    {
        $row = DB::table('tenant_settings')->first(['level', 'template_json']);

        return $row !== null && ! in_array('sales', Template::of((string) $row->level, $row->template_json)['off'], true);
    }

    public function mayPause(): bool
    {
        return in_array(DB::table('tenant_settings')->value('level'), [Level::Higher->value, Level::Company->value], true);
    }
}
