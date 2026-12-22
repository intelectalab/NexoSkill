<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Se comprueba en cada petición: suspender a alguien del equipo, o cambiarle la contraseña o el teléfono, lo saca de inmediato. */
final class EnsurePlatformAdmin
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        $admin = $request->user('platform');

        if (! $admin instanceof PlatformAdmin || ! $admin->mayUse($request->session())) {
            return new JsonResponse(['code' => 'UNAUTHENTICATED', 'message' => 'Ingresa de nuevo.'], 401);
        }

        return $next($request);
    }
}
