<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Http;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/** El administrador de la institución elige su color. La interfaz lo ajusta para que se lea en cada tema. */
final class AppearanceController
{
    public function __invoke(Request $request, TenantContext $context): JsonResponse
    {
        $request->merge(['brand_color' => mb_strtolower($request->string('brand_color')->value())]);
        $request->validate(['brand_color' => ['required', 'regex:/^#[0-9a-f]{6}$/D']], ['brand_color.*' => 'Elige un color.']);
        $color = $request->string('brand_color')->value();

        DB::transaction(function () use ($color, $context, $request): void {
            // La base solo deja cambiar la fila de esta institución, y solo a su administrador.
            $before = DB::table('tenant_settings')->lockForUpdate()->value('brand_color');
            DB::table('tenant_settings')->update(['brand_color' => $color, 'updated_at' => now()]);

            if ($before !== $color) {
                DB::table('audit_events')->insert([
                    'tenant_id' => $context->tenantId(), 'actor_user_id' => $context->userId(), 'action' => 'institution.appearance_changed',
                    'subject_type' => 'institution', 'subject_id' => $context->tenantId(), 'ip_address' => $request->ip(),
                    'changes_json' => json_encode(['brand_color' => [$before, $color]], JSON_THROW_ON_ERROR),
                ]);
            }
        });

        return new JsonResponse(['data' => ['brand_color' => $color]]);
    }

    public function logo(Request $request, ImageStore $images, TenantContext $context): JsonResponse
    {
        $request->validate(['logo' => ['required', 'file', 'max:5120']], ['logo.*' => 'Sube una imagen de hasta 5 MB.']);
        $upload = $request->file('logo');
        assert($upload instanceof UploadedFile);

        $id = DB::transaction(function () use ($images, $upload, $context, $request): string {
            $id = $images->storeLogo($upload);
            DB::table('tenant_settings')->update(['logo_file_id' => $id, 'updated_at' => now()]);
            $this->audit($context, $request, 'institution.logo_changed', ['logo' => $id]);

            return $id;
        });

        return new JsonResponse(['data' => ['logo' => self::logoUrl($id)]]);
    }

    public function removeLogo(Request $request, TenantContext $context): JsonResponse
    {
        DB::transaction(function () use ($context, $request): void {
            DB::table('tenant_settings')->update(['logo_file_id' => null, 'updated_at' => now()]);
            $this->audit($context, $request, 'institution.logo_removed', []);
        });

        return new JsonResponse(['data' => ['logo' => null]]);
    }

    /** Cambia con cada logo nuevo: el navegador no muestra uno guardado de antes. */
    public static function logoUrl(?string $fileId): ?string
    {
        return $fileId === null ? null : "/api/v1/institution/logo?v=$fileId";
    }

    /** @param array<string, mixed> $changes */
    private function audit(TenantContext $context, Request $request, string $action, array $changes): void
    {
        DB::table('audit_events')->insert([
            'tenant_id' => $context->tenantId(), 'actor_user_id' => $context->userId(), 'action' => $action,
            'subject_type' => 'institution', 'subject_id' => $context->tenantId(), 'ip_address' => $request->ip(),
            'changes_json' => json_encode((object) $changes, JSON_THROW_ON_ERROR),
        ]);
    }
}
