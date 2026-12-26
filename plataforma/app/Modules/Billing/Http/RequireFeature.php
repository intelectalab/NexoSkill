<?php

declare(strict_types=1);

namespace App\Modules\Billing\Http;

use App\Modules\Billing\Application\Contracts\Plan;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Exige que el plan traiga una función: ->middleware('plan:MOCKS'). Va en lo que agrega, no en lo que se mira. */
final readonly class RequireFeature
{
    public function __construct(private Plan $plan) {}

    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next, string $key): Response
    {
        $this->plan->demand($key);

        return $next($request);
    }
}
