<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Http;

use App\Modules\Ai\Application\Contracts\AiAccess;
use App\Modules\Files\Application\Contracts\UploadLimits;
use App\Modules\Tenancy\Application\Contracts\EmbedSites;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Modules\Tenancy\Application\Contracts\Look;
use App\Modules\Tenancy\Application\Template;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/** Lo que ve cualquiera que abre la dirección, antes de ingresar. */
final class InstitutionController
{
    public function __invoke(Features $features, UploadLimits $limits, AiAccess $ai): JsonResponse
    {
        // Sin filtro por institución: la base solo muestra la de esta petición.
        $institution = DB::table('tenants')
            ->join('tenant_settings', 'tenant_settings.tenant_id', '=', 'tenants.id')
            ->sole(['tenants.name', 'tenants.kind', 'tenant_settings.brand_color', 'tenant_settings.logo_file_id', 'tenant_settings.level', 'tenant_settings.style', 'tenant_settings.setup_at', 'tenant_settings.look_json', 'tenant_settings.classic_look', 'tenant_settings.other_ages',
                'tenant_settings.template_json', 'tenant_settings.login_title', 'tenant_settings.login_text', 'tenant_settings.login_photo_id',
                'tenant_settings.idle_minutes', 'tenant_settings.legal_name', 'tenant_settings.tax_id', 'tenant_settings.address', 'tenant_settings.kid_doors', 'tenant_settings.embed_sites', 'tenant_settings.country', 'tenant_settings.currency']);

        $ownBrand = $features->ownBrand();

        return new JsonResponse(['data' => [
            'name' => $institution->name,
            // La cuenta personal de un docente se ve sin nada de lo que es de una institución
            'personal' => $institution->kind === 'TEACHER',
            'brand_color' => $institution->brand_color,
            'level' => $institution->level,
            'style' => $institution->style,
            'look' => Look::of($ownBrand ? $institution->look_json : null),
            // De antes: con la letra y los bordes que traía su tipo cuando se creó
            'classic_look' => $institution->classic_look,
            // Al armar un curso se ofrecen los aspectos de todas las edades, no solo los afines a su tipo
            'other_ages' => $institution->other_ages,
            // Sin marca propia en su plan se ve con el aspecto inicial de su tipo; lo que eligió queda guardado
            'own_brand' => $ownBrand,
            'template' => Template::of($institution->level, $institution->template_json),
            // Al alumno no se le muestra; a quien enseña o administra se le explica
            ...$features->plan(),
            'needs_setup' => $institution->setup_at === null,
            'logo' => AppearanceController::logoUrl($institution->logo_file_id),
            'login_title' => $institution->login_title,
            'login_text' => $institution->login_text,
            'web' => $features->showsWeb(),
            'signup' => $features->opensSignup(),
            'google' => $features->entersWithGoogle(),
            'microsoft' => $features->microsoftTenant() !== null,
            // Sin una llave del proveedor, de la plataforma o suya, nada de la IA aparece
            'ai' => $ai->isOpen(),
            // Un colegio con su salón de kinder también las tiene
            'kid_doors' => $institution->kind === 'TEACHER' ? null : DetailsController::doors($institution->kid_doors),
            'idle_minutes' => $institution->idle_minutes,
            // Lo que se comprueba antes de subir, y de qué sitios se puede incrustar algo en un texto
            'file_limits' => $limits->now(),
            // Con qué moneda se escriben sus precios, y con qué prefijo se entiende un teléfono
            'country' => $institution->country,
            'currency' => $institution->currency,
            'embed_sites' => EmbedSites::of($institution->embed_sites),
            // Los que la ley pide en el libro de reclamaciones
            'legal' => ['name' => $institution->legal_name, 'tax_id' => $institution->tax_id, 'address' => $institution->address],
            'photo' => EntranceController::photoUrl($institution->login_photo_id),
        ]]);
    }
}
