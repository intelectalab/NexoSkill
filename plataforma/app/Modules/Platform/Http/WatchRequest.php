<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Infrastructure\Incidents;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/** Le pone un número a cada petición, para encontrarla en el registro, y cuenta las que fallan o tardan. */
final class WatchRequest
{
    private const float SLOW_SECONDS = 2.0;

    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        $id = (string) Str::uuid7();
        Context::add('request_id', $id);
        $start = microtime(true);

        $response = $next($request);
        $response->headers->set('X-Request-Id', $id);
        $seconds = microtime(true) - $start;

        try {
            // 503 es un servicio caído: lo dice su propia alerta
            if ($response->getStatusCode() >= 500 && $response->getStatusCode() !== 503) {
                Incidents::add(Incidents::ERRORS);
            }
            if ($seconds > self::SLOW_SECONDS) {
                Incidents::add(Incidents::SLOW);
                Log::warning('Petición lenta', ['route' => $request->route()?->uri(), 'method' => $request->method(), 'seconds' => round($seconds, 2)]);
            }
        } catch (Throwable) {
            // Contar no puede romper una respuesta que ya está lista
        }

        return $response;
    }
}
