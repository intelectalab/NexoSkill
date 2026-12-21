<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Http;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/** Lo que ve cualquiera que abre la dirección, antes de ingresar. */
final class InstitutionController
{
    public function __invoke(): JsonResponse
    {
        // Sin filtro por institución: la base solo muestra la de esta petición.
        $institution = DB::table('tenants')
            ->join('tenant_settings', 'tenant_settings.tenant_id', '=', 'tenants.id')
            ->sole(['tenants.name', 'tenant_settings.brand_color']);

        return new JsonResponse(['data' => $institution]);
    }
}
