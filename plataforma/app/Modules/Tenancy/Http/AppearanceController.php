<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Http;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Modules\Tenancy\Application\Contracts\Look;
use App\Modules\Tenancy\Application\Template;
use App\Shared\Tenancy\Level;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** El administrador de la institución elige sus colores, su letra, su nivel y su diseño. La interfaz ajusta el color para que se lea en cada tema. */
final class AppearanceController
{
    public function __invoke(Request $request, TenantContext $context, Features $features): JsonResponse
    {
        Look::prepare($request);
        $request->validate(
            [...Look::rules(), 'level' => ['sometimes', 'required', Rule::enum(Level::class)], 'other_ages' => ['sometimes', 'required', 'boolean']],
            [...Look::messages(), 'level.*' => 'Elige un tipo de institución.', 'other_ages.*' => 'Elige sí o no.'],
        );
        /** @var array<string, string|bool|null> $wanted */
        $wanted = $request->only(['brand_color', 'level', 'style']);
        if ($request->has('look')) {
            $wanted['look_json'] = Look::toJson($request->array('look'));
        }

        if ($request->has('other_ages')) {
            $wanted['other_ages'] = $request->boolean('other_ages');
        }

        if (! $features->ownBrand()) {
            // Su plan no la trae: solo puede cambiar de tipo y decir para qué edades da cursos. El logo va aparte y siempre se puede
            $wanted = array_intersect_key($wanted, ['level' => 0, 'other_ages' => 0]);
        }

        $saved = DB::transaction(function () use ($wanted, $context, $request): array {
            // La base solo deja cambiar la fila de esta institución, y solo a su administrador.
            $before = (array) DB::table('tenant_settings')->lockForUpdate()->sole(['brand_color', 'level', 'style', 'look_json', 'other_ages']);
            // La base guarda las claves en su orden y con espacios: se comparan escritas igual
            $before['look_json'] = Look::toJson(Look::of($before['look_json']));
            $changes = array_filter($wanted, fn (string|bool|null $value, string $field): bool => $value !== $before[$field], ARRAY_FILTER_USE_BOTH);

            if ($changes !== []) {
                DB::table('tenant_settings')->update([...$changes, 'updated_at' => now()]);
                $log = [];
                foreach ($changes as $field => $value) {
                    $log[$field] = $field === 'look_json' ? [Look::of($before[$field]), Look::of(is_string($value) ? $value : null)] : [$before[$field], $value];
                }
                $this->audit($context, $request, 'institution.appearance_changed', $log);
            }

            // Si cambió de tipo, la base ya le puso la plantilla del nuevo.
            $saved = [...$before, ...$changes];

            $look = $saved['look_json'];
            unset($saved['look_json']);

            return [...$saved, 'look' => Look::of(is_string($look) ? $look : null), 'template' => Template::of((string) $saved['level'], DB::table('tenant_settings')->value('template_json'))];
        });

        return new JsonResponse(['data' => $saved]);
    }

    /** Terminó «Crea tu sitio», o prefirió dejarlo para después. No se le vuelve a mostrar solo. */
    public function finishSetup(Request $request, TenantContext $context): JsonResponse
    {
        DB::transaction(function () use ($request, $context): void {
            if (DB::table('tenant_settings')->whereNull('setup_at')->update(['setup_at' => now()]) === 1) {
                $this->audit($context, $request, 'institution.setup_finished', []);
            }
        });

        return new JsonResponse(['data' => ['needs_setup' => false]]);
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
