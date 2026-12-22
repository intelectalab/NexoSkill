<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Http;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/** Lo que recibe a quien va a ingresar: un mensaje y una foto, a gusto del administrador de la institución. */
final readonly class EntranceController
{
    public function __construct(private TenantContext $context) {}

    public function update(Request $request): JsonResponse
    {
        $clean = $request->validate([
            'login_title' => ['nullable', 'string', 'max:90'],
            'login_text' => ['nullable', 'string', 'max:300'],
        ], ['login_title.*' => 'Admite hasta 90 letras.', 'login_text.*' => 'Admite hasta 300 letras.']);
        $values = ['login_title' => $clean['login_title'] ?? null, 'login_text' => $clean['login_text'] ?? null];
        $this->save($request, $values, 'institution.entrance_changed');

        return new JsonResponse(['data' => $values]);
    }

    public function photo(Request $request, ImageStore $images): JsonResponse
    {
        $request->validate(['photo' => ['required', 'file', 'max:10240']], ['photo.*' => 'Sube una imagen de hasta 10 MB.']);
        $upload = $request->file('photo');
        assert($upload instanceof UploadedFile);

        $id = DB::transaction(function () use ($images, $upload, $request): string {
            $id = $images->storeEntrancePhoto($upload);
            $this->save($request, ['login_photo_id' => $id], 'institution.entrance_photo_changed');

            return $id;
        });

        return new JsonResponse(['data' => ['photo' => self::photoUrl($id)]]);
    }

    public function removePhoto(Request $request): JsonResponse
    {
        $this->save($request, ['login_photo_id' => null], 'institution.entrance_photo_removed');

        return new JsonResponse(['data' => ['photo' => null]]);
    }

    /** Cambia con cada foto nueva: el navegador no muestra una guardada de antes. */
    public static function photoUrl(?string $fileId): ?string
    {
        return $fileId === null ? null : "/api/v1/institution/entrance/photo?v=$fileId";
    }

    /** @param array<string, string|null> $values */
    private function save(Request $request, array $values, string $action): void
    {
        DB::transaction(function () use ($request, $values, $action): void {
            // La base solo deja cambiar la fila de esta institución, y solo a su administrador.
            DB::table('tenant_settings')->update([...$values, 'updated_at' => now()]);
            DB::table('audit_events')->insert([
                'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->context->userId(), 'action' => $action,
                'subject_type' => 'institution', 'subject_id' => $this->context->tenantId(), 'ip_address' => $request->ip(),
                'changes_json' => json_encode((object) $values, JSON_THROW_ON_ERROR),
            ]);
        });
    }
}
