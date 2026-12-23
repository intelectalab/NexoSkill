<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Illuminate\Http\Request;

/** Quién del equipo hace la petición. */
final class PlatformAdminId
{
    public static function of(Request $request): string
    {
        $admin = $request->user('platform');
        abort_unless($admin instanceof PlatformAdmin, 401);

        return $admin->id;
    }
}
