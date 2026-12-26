<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/** Sesión del aula: la cookie vale solo para la dirección de esa institución. */
final class InstitutionSession
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        // Cuánto dura sin uso lo decide la institución
        $minutes = DB::table('tenant_settings')->value('idle_minutes');
        config([
            'session.cookie' => 'nexo_aula',
            'session.domain' => null,
            'session.lifetime' => is_numeric($minutes) ? (int) $minutes : 120,
            'session.expire_on_close' => true,
            'session.same_site' => 'lax',
        ]);

        return $next($request);
    }
}
