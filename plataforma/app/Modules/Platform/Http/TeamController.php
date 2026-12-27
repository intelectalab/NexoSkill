<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Modules\Platform\Domain\TeamPermissions;
use App\Modules\Platform\Infrastructure\PlatformAdmin;
use App\Modules\Platform\Infrastructure\TeamStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** El equipo de NexoSkill: quién entra y qué puede hacer. */
final readonly class TeamController
{
    private const array TEXTS = [
        'name.*' => 'Escribe el nombre, en hasta 120 letras.', 'email.unique' => 'Esa persona ya está en el equipo.', 'email.*' => 'Escribe un correo válido.', 'role_ids.*' => 'Elige al menos un rol.',
        'permissions.*' => 'Elige qué puede hacer.', 'password.*' => 'Escribe una contraseña de 12 letras o más.',
    ];

    public function __construct(private TeamStore $team) {}

    public function index(): JsonResponse
    {
        return new JsonResponse(['data' => $this->team->all()]);
    }

    /** Lo que hizo el equipo con las instituciones. Se guarda solo y nadie lo puede borrar. */
    public function audit(Request $request): JsonResponse
    {
        $page = $this->team->audit(mb_substr($request->string('q')->trim()->value(), 0, 100));

        return new JsonResponse(['data' => $page->items(), 'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()]]);
    }

    public function invite(Request $request): JsonResponse
    {
        $request->merge(['email' => mb_strtolower($request->string('email')->trim()->value())]);
        $request->validate(['name' => ['required', 'string', 'max:120'], 'email' => ['required', 'email', 'max:254', Rule::unique('pgsql_platform.platform_admins', 'email')], ...self::roles()], self::TEXTS);
        $this->team->invite($request->string('name')->squish()->value(), $request->string('email')->value(), self::strings($request, 'role_ids'), self::by($request));

        return $this->index()->setStatusCode(201);
    }

    public function again(Request $request, string $person): JsonResponse
    {
        $this->team->inviteAgain($person, self::by($request));

        return $this->index();
    }

    public function update(Request $request, string $person): JsonResponse
    {
        $request->validate(['name' => ['required', 'string', 'max:120'], 'active' => ['required', 'boolean'], ...self::roles()], self::TEXTS);
        $this->team->change($person, $request->string('name')->squish()->value(), self::strings($request, 'role_ids'), $request->boolean('active'), self::by($request));

        return $this->index();
    }

    public function forgetPhone(Request $request, string $person): JsonResponse
    {
        $this->team->forgetPhone($person, self::by($request));

        return $this->index();
    }

    public function saveRole(Request $request, ?string $role = null): JsonResponse
    {
        $request->validate(['name' => ['required', 'string', 'max:60'], 'permissions' => ['required', 'array', 'min:1'], 'permissions.*' => ['distinct', Rule::in(array_keys(TeamPermissions::ALL))]], self::TEXTS);
        $this->team->saveRole($role, $request->string('name')->squish()->value(), self::strings($request, 'permissions'), self::by($request));

        return $this->index();
    }

    public function removeRole(string $role): JsonResponse
    {
        $this->team->removeRole($role);

        return $this->index();
    }

    /** Sin sesión: solo con el enlace de la invitación. */
    public function accept(Request $request): JsonResponse
    {
        $request->validate(['token' => ['required', 'string', 'max:100'], 'password' => ['required', 'string', 'min:12', 'max:255']], self::TEXTS);
        $this->team->accept($request->string('token')->value(), $request->string('password')->value());

        return new JsonResponse(null, 204);
    }

    /** @return array<string, list<mixed>> */
    private static function roles(): array
    {
        return ['role_ids' => ['required', 'array', 'min:1', 'max:20'], 'role_ids.*' => ['uuid', 'distinct', Rule::exists('pgsql_platform.platform_roles', 'id')]];
    }

    /** @return list<string> */
    private static function strings(Request $request, string $field): array
    {
        /** @var list<string> */
        return array_values($request->array($field));
    }

    private static function by(Request $request): PlatformAdmin
    {
        $admin = $request->user('platform');
        abort_unless($admin instanceof PlatformAdmin, 401);

        return $admin;
    }
}
