<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/** Lo que solo existe en la cuenta personal de un docente. En una institución, esas direcciones no están. */
final class PersonalAccount
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(DB::table('tenants')->where('kind', 'TEACHER')->exists(), 404);

        return $next($request);
    }
}
