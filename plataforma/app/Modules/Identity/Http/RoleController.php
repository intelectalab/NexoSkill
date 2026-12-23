<?php

declare(strict_types=1);

namespace App\Modules\Identity\Http;

use App\Modules\Identity\Application\Roles;
use App\Modules\Identity\Domain\Permission;
use App\Modules\Identity\Domain\Role;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final readonly class RoleController
{
    public function __construct(private Roles $roles) {}

    public function index(): JsonResponse
    {
        return $this->all();
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['base_role' => ['required', Rule::in([Role::Teacher->value, Role::Administrator->value])]], ['base_role.*' => 'Elige si es docente o administrador.']);
        [$name, $permissions] = self::input($request);

        return $this->all(201, $this->roles->create($name, Role::from($request->string('base_role')->value()), $permissions));
    }

    public function update(Request $request, string $role): JsonResponse
    {
        $this->roles->update($role, ...self::input($request));

        return $this->all();
    }

    public function destroy(string $role): JsonResponse
    {
        $this->roles->delete($role);

        return $this->all();
    }

    private function all(int $status = 200, ?string $created = null): JsonResponse
    {
        return new JsonResponse([
            'data' => $this->roles->all(), 'created' => $created,
            'permissions' => array_map(fn (Permission $p): array => ['code' => $p->value, 'label' => $p->label(), 'group' => $p->group(), 'only_administrators' => $p->onlyAdministrators()], Permission::cases()),
        ], $status);
    }

    /** @return array{string, list<string>} */
    private static function input(Request $request): array
    {
        $request->validate(['name' => ['required', 'string', 'max:60'], 'permissions' => ['present', 'array', 'max:50'], 'permissions.*' => ['string', Rule::enum(Permission::class)]],
            ['name.*' => 'Escribe el nombre del rol, en hasta 60 letras.', 'permissions*' => 'Elige los permisos otra vez.']);
        /** @var list<string> $permissions */
        $permissions = array_values((array) $request->input('permissions'));

        return [$request->string('name')->squish()->value(), $permissions];
    }
}
