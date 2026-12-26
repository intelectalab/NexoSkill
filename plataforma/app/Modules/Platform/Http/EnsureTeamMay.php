<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Se comprueba en cada petición, y basta con uno de los permisos: ocultar el botón no basta. */
final class EnsureTeamMay
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next, string ...$any): Response
    {
        $admin = $request->user('platform');
        abort_unless($admin instanceof PlatformAdmin && array_any($any, $admin->may(...)), 403, 'Tu rol no permite hacer esto.');

        return $next($request);
    }
}
