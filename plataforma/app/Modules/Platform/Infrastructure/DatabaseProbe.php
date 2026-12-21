<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Platform\Application\ServiceProbe;
use Illuminate\Support\Facades\DB;

/** La base responde y la aplicación no entró con un rol que se salte la separación entre instituciones. */
final class DatabaseProbe implements ServiceProbe
{
    public function code(): string
    {
        return 'database';
    }

    public function check(): bool
    {
        return (bool) DB::scalar('SELECT NOT (rolsuper OR rolbypassrls) FROM pg_roles WHERE rolname = current_user');
    }
}
