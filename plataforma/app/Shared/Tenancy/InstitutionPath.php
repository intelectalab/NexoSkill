<?php

declare(strict_types=1);

namespace App\Shared\Tenancy;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Las instituciones por ruta: <dominio>/colegio/api/… se atiende igual que colegio.<dominio>/api/…
 * Corre antes que las rutas, así nada más en la plataforma necesita saber cuál de las dos se usó.
 */
final class InstitutionPath
{
    /** @param Closure(Request): Response $next */
    public function handle(Request $request, Closure $next): Response
    {
        // Vuelve a su valor en cada petición: el proceso atiende muchas
        config(['session.path' => '/']);
        $domain = config()->string('tenancy.domain');

        if ($request->getHost() === $domain && preg_match('#^/([a-z0-9-]{3,63})(/api/v1/.*)$#sD', $request->server->getString('REQUEST_URI'), $parts) === 1) {
            [, $slug, $uri] = $parts;
            $port = $request->getPort();
            $server = $request->server->all();
            $server['HTTP_HOST'] = "$slug.$domain".(in_array($port, [80, 443, null], true) ? '' : ":$port");
            $server['REQUEST_URI'] = $uri;
            // Las cookies de una institución no llegan a otra, aunque compartan el dominio
            config(['session.path' => "/$slug"]);
            $request->initialize($request->query->all(), $request->request->all(), $request->attributes->all(), $request->cookies->all(),
                $request->files->all(), $server, $request->getContent());
        }

        return $next($request);
    }
}
