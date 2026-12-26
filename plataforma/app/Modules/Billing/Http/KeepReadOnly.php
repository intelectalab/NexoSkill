<?php

declare(strict_types=1);

namespace App\Modules\Billing\Http;

use App\Shared\Tenancy\ResolveInstitution;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Con el plan vencido se entra, se mira y se descarga todo; no se agrega, no se publica ni se empieza nada. */
final class KeepReadOnly
{
    /** Entrar y salir, terminar lo que ya se empezó, pedir ayuda y pedir otro plan. */
    private const array OPEN = [
        'session', 'session/*', 'password', 'password/*', 'me/password', 'notices', 'notices/*', 'institution/plan/request',
        'support', 'support/*', 'complaints', 'complaints/*', 'web/complaints',
        'quiz-attempts/*', 'challenge-attempts/*',
    ];

    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->attributes->get(ResolveInstitution::PLAN_STATE) !== 'READ_ONLY' || $request->isMethodSafe() || $request->is(array_map(fn (string $p): string => "api/v1/$p", self::OPEN))) {
            return $next($request);
        }

        return new JsonResponse(['code' => 'READ_ONLY', 'message' => 'Por ahora solo se puede mirar y descargar. La administración de tu institución puede reactivar el plan.'], 402);
    }
}
