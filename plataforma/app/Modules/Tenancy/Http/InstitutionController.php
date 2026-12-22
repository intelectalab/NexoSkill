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
            ->sole(['tenants.name', 'tenant_settings.brand_color', 'tenant_settings.logo_file_id', 'tenant_settings.level']);

        return new JsonResponse(['data' => [
            'name' => $institution->name,
            'brand_color' => $institution->brand_color,
            'level' => $institution->level,
            'logo' => AppearanceController::logoUrl($institution->logo_file_id),
        ]]);
    }
}
