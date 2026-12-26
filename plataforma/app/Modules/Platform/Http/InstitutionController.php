<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Identity\Application\Contracts\AdministratorInviter;
use App\Modules\Platform\Infrastructure\InstitutionStore;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;
use stdClass;

final readonly class InstitutionController
{
    public function __construct(private InstitutionStore $store) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['q' => ['nullable', 'string', 'max:100']]);
        $page = $this->store->search(trim($request->string('q')->value()));

        return new JsonResponse([
            'data' => array_map(self::present(...), $page->items()),
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ]);
    }

    public function store(InstitutionRequest $request): JsonResponse
    {
        try {
            $id = $this->store->create([...$request->details(), 'slug' => $request->string('slug')->value()], self::adminId($request));
        } catch (UniqueConstraintViolationException) {
            // Dos personas crearon la misma dirección a la vez.
            throw ValidationException::withMessages(['slug' => $request->messages()['slug.unique']]);
        }

        return $this->respond($id, 201);
    }

    public function update(InstitutionRequest $request, string $institution): JsonResponse
    {
        abort_unless($this->store->update($institution, $request->details(), self::adminId($request)), 404);

        return $this->respond($institution);
    }

    public function suspend(Request $request, string $institution): JsonResponse
    {
        return $this->changeStatus($request, $institution, 'SUSPENDED');
    }

    public function reactivate(Request $request, string $institution): JsonResponse
    {
        return $this->changeStatus($request, $institution, 'ACTIVE');
    }

    public function inviteAdministrator(Request $request, AdministratorInviter $inviter, string $institution): JsonResponse
    {
        abort_if($this->store->find($institution) === null, 404);

        $person = $inviter->invite($institution, $request->only(['first_name', 'last_name', 'email']));
        $this->store->recordInvitation($institution, $person, self::adminId($request));

        return new JsonResponse(null, 204);
    }

    public function forgetAdministratorPhone(Request $request, AdministratorInviter $inviter, string $institution): JsonResponse
    {
        abort_if($this->store->find($institution) === null, 404);
        $request->validate(['email' => ['required', 'string', 'email', 'max:254']], ['email.*' => 'Escribe un correo válido.']);

        $person = $inviter->forgetPhone($institution, mb_strtolower($request->string('email')->value()));
        $this->store->recordPhoneForgotten($institution, $person, self::adminId($request));

        return new JsonResponse(null, 204);
    }

    private function changeStatus(Request $request, string $id, string $status): JsonResponse
    {
        $request->validate(['reason' => ['required', 'string', 'max:300']], ['reason.*' => 'Escribe el motivo, en hasta 300 letras.']);

        abort_unless($this->store->changeStatus($id, $status, $request->string('reason')->value(), self::adminId($request)), 404);

        return $this->respond($id);
    }

    private function respond(string $id, int $status = 200): JsonResponse
    {
        $institution = $this->store->find($id) ?? abort(404);

        return new JsonResponse(['data' => self::present($institution)], $status);
    }

    private static function adminId(Request $request): string
    {
        $admin = $request->user('platform');
        abort_unless($admin instanceof PlatformAdmin, 401);

        return $admin->id;
    }

    /** @return array<string, mixed> */
    private static function present(stdClass $row): array
    {
        return [
            'id' => $row->id,
            'name' => $row->name,
            'slug' => $row->slug,
            'url' => str_replace('{slug}', $row->slug, config()->string('tenancy.institution_url')),
            'status' => $row->status,
            'listed' => $row->listed,
            'own_brand' => $row->own_brand,
            'lead_id' => $row->lead_id ?? null,
            'brand_color' => $row->brand_color,
            'level' => $row->level,
            'contact_email' => $row->contact_email,
            'contact_phone' => $row->contact_phone,
            'created_at' => Carbon::parse($row->created_at)->toIso8601String(),
        ];
    }
}
