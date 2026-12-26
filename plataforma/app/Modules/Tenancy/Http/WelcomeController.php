<?php

declare(strict_types=1);

namespace App\Modules\Tenancy\Http;

use App\Modules\Files\Application\Contracts\ImageStore;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/** La bienvenida del inicio del alumno: un texto y una imagen. Solo la ve quien ya ingresó. */
final readonly class WelcomeController
{
    public function __construct(private TenantContext $context) {}

    public function show(): JsonResponse
    {
        $row = DB::table('tenant_settings')->sole(['home_text', 'home_photo_id']);

        return new JsonResponse(['data' => ['text' => $row->home_text, 'photo' => self::photoUrl($row->home_photo_id)]]);
    }

    public function update(Request $request): JsonResponse
    {
        $clean = $request->validate(['text' => ['present', 'nullable', 'string', 'max:200']], ['text.*' => 'Admite hasta 200 letras.']);
        $this->save($request, ['home_text' => $clean['text']], 'institution.welcome_changed');

        return $this->show();
    }

    public function photo(Request $request, ImageStore $images): JsonResponse
    {
        $request->validate(['photo' => ['required', 'file', 'max:10240']], ['photo.*' => 'Sube una imagen de hasta 10 MB.']);
        $upload = $request->file('photo');
        assert($upload instanceof UploadedFile);
        DB::transaction(fn () => $this->save($request, ['home_photo_id' => $images->storeWelcomePhoto($upload)], 'institution.welcome_photo_changed'));

        return $this->show();
    }

    public function removePhoto(Request $request): JsonResponse
    {
        $this->save($request, ['home_photo_id' => null], 'institution.welcome_photo_removed');

        return $this->show();
    }

    /** Cambia con cada foto nueva: el navegador no muestra una guardada de antes. */
    private static function photoUrl(?string $fileId): ?string
    {
        return $fileId === null ? null : "/api/v1/institution/welcome/photo?v=$fileId";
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
