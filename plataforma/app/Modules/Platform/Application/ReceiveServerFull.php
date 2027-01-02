<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use App\Modules\Files\Domain\Events\ServerFull;
use App\Modules\Platform\Infrastructure\TeamStore;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

/** El servidor ya no le guarda archivos a una institución: se entera quien administra la plataforma, una vez por cada techo. */
final class ReceiveServerFull
{
    private const int AGAIN_DAYS = 30;

    public function handle(ServerFull $event): void
    {
        $what = $event->gb === null ? 'disk' : "{$event->tenantId}:{$event->gb}";
        if (! Cache::add("platform:server-full:$what", 1, now()->addDays($event->gb === null ? 1 : self::AGAIN_DAYS))) {
            return;
        }
        $name = DB::connection('pgsql_platform')->table('tenants')->where('id', $event->tenantId)->value('name');
        $name = is_string($name) ? $name : '';
        $body = $event->gb === null
            ? "El disco del servidor se quedó sin lugar y ya no se guardan archivos. Lo notó $name, pero les pasa a todas las instituciones."
            : "$name llegó a {$event->gb} GB, el techo del servidor para una sola institución, y su personal ya no puede subir archivos; las entregas de sus alumnos se siguen recibiendo. No es por su plan. Si su plan trae más, sube INSTITUCION_GB en el servidor.";
        foreach (TeamStore::who(null)->pluck('a.email') as $email) {
            Mail::to($email)->queue(new TeamLetter('El servidor ya no guarda archivos', $body, '/uso', 'Ver los clientes'));
        }
    }
}
