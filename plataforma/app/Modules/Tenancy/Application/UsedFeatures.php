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
        return in_array(DB::table('tenant_settings')->value('level'), [Level::Higher->value, Level::Academy->value, Level::Center->value, Level::Company->value], true);
    }

    public function showsWeb(): bool
    {
        return (bool) DB::table('tenant_settings')->value('web_open') && $this->sells();
    }

    public function openWeb(bool $open): void
    {
        DB::table('tenant_settings')->update(['web_open' => $open]);
    }
}
