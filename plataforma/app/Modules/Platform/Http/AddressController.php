<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

/**
 * El servidor web pregunta aquí antes de pedir un certificado HTTPS: solo para direcciones nuestras.
 * Sin esto, cualquiera podría agotar los que se nos permiten. Desde Internet no se llega a esta ruta.
 */
final class AddressController
{
    public function __invoke(Request $request): Response
    {
        $host = strtolower($request->string('domain')->value());
        $domain = config()->string('tenancy.domain');
        $known = in_array($host, [$domain, "www.$domain", config()->string('tenancy.admin_host'), parse_url(config()->string('tenancy.content_url'), PHP_URL_HOST)], true)
            || (str_ends_with($host, ".$domain") && DB::selectOne('select 1 from app.resolve_institution(?)', [substr($host, 0, -strlen(".$domain"))]) !== null);

        return new Response('', $known ? 200 : 404);
    }
}
