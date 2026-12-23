<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Domain\Permission;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Exige un permiso a quien ya pasó por «person»: ->middleware('may:courses.edit'). */
final class RequirePermission
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next, string $permission): Response
    {
        return Authenticate::person($request)->may(Permission::from($permission))
            ? $next($request)
            : new JsonResponse(['code' => 'FORBIDDEN', 'message' => 'Tu rol no permite hacer esto. Pídelo a un administrador de tu institución.'], 403);
    }
}
