<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Http;

use App\Modules\Tenancy\Application\Contracts\Features;
use App\Modules\Tenancy\Application\Look;
use App\Modules\Tenancy\Application\Template;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/** Lo que ve cualquiera que abre la dirección, antes de ingresar. */
final class InstitutionController
{
    public function __invoke(Features $features): JsonResponse
    {
        // Sin filtro por institución: la base solo muestra la de esta petición.
        $institution = DB::table('tenants')
            ->join('tenant_settings', 'tenant_settings.tenant_id', '=', 'tenants.id')
            ->sole(['tenants.name', 'tenant_settings.brand_color', 'tenant_settings.logo_file_id', 'tenant_settings.level', 'tenant_settings.style', 'tenant_settings.setup_at', 'tenant_settings.look_json',
                'tenant_settings.template_json', 'tenant_settings.login_title', 'tenant_settings.login_text', 'tenant_settings.login_photo_id']);

        return new JsonResponse(['data' => [
            'name' => $institution->name,
            'brand_color' => $institution->brand_color,
            'level' => $institution->level,
            'style' => $institution->style,
            'look' => Look::of($institution->look_json),
            'template' => Template::of($institution->level, $institution->template_json),
            'needs_setup' => $institution->setup_at === null,
            'logo' => AppearanceController::logoUrl($institution->logo_file_id),
            'login_title' => $institution->login_title,
            'login_text' => $institution->login_text,
            'web' => $features->showsWeb(),
            'photo' => EntranceController::photoUrl($institution->login_photo_id),
        ]]);
    }
}
