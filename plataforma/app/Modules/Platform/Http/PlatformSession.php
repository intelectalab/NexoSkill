<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Sesión propia, separada de las aulas: la cookie vale solo para la dirección de administración. */
final class PlatformSession
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        config([
            'session.cookie' => 'nexo_plataforma',
            'session.domain' => null,
            'session.lifetime' => 30,
            'session.expire_on_close' => true,
            'session.same_site' => 'strict',
        ]);

        return $next($request);
    }
}
