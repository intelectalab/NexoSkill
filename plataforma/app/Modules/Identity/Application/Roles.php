<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Domain\Permission;
use App\Modules\Identity\Domain\Role;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Los roles de la institución. Cada uno es de un tipo (docente o administrador), que decide qué pantallas hay;
 * los permisos quitan, nunca agregan. El administrador de fábrica no se toca y nadie cambia su propio rol:
 * así siempre queda alguien que puede devolver un permiso.
 */
final readonly class Roles
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private AuditTrail $audit) {}

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        $granted = DB::table('role_permissions')->get(['role_id', 'permission_code'])->groupBy('role_id');
        $people = DB::table('user_roles')->groupBy('role_id')->selectRaw('role_id, count(*) as total')->pluck('total', 'role_id');
        $mine = $this->ownRole();

        return array_values(DB::table('roles')->orderByRaw("array_position(array['COORDINATOR','TEACHER','STUDENT','PARENT'], base_role::text)")->orderByDesc('is_system')->orderBy('name')->get()
            ->map(function (stdClass $r) use ($granted, $people, $mine): array {
                $role = Role::from($r->base_role);
                $all = array_column(Permission::for($role), 'value');

                return [
                    'id' => $r->id, 'name' => $r->name, 'base_role' => $r->base_role, 'system' => $r->is_system, 'people' => (int) ($people[$r->id] ?? 0),
                    'locked' => self::isLocked($r), 'mine' => $r->id === $mine,
                    'permissions' => $r->restricted ? array_values(array_intersect($all, $granted->get($r->id)?->pluck('permission_code')->all() ?? [])) : $all,
                ];
            })->all());
    }

    /** @param list<string> $permissions */
    public function create(string $name, Role $base, array $permissions): string
    {
        $id = (string) Str::uuid7();
        self::named(fn () => DB::transaction(function () use ($id, $name, $base, $permissions): void {
            DB::table('roles')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'name' => $name, 'base_role' => $base->value]);
            $this->grant($id, $base, $permissions);
            $this->audit->note('role.created', 'role', $id, ['name' => $name, 'permissions' => $permissions]);
        }));

        return $id;
    }

    /** @param list<string> $permissions */
    public function update(string $id, string $name, array $permissions): void
    {
        self::named(fn () => DB::transaction(function () use ($id, $name, $permissions): void {
            $role = $this->editable($id);
            // Los de fábrica conservan su nombre: es el que se usa al agregar personas
            $name = $role->is_system ? $role->name : $name;
            DB::table('roles')->where('id', $id)->update(['name' => $name]);
            $this->grant($id, Role::from($role->base_role), $permissions);
            $this->audit->note('role.updated', 'role', $id, ['name' => $name, 'permissions' => $permissions]);
        }));
    }

    public function delete(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $role = $this->editable($id);
            abort_if($role->is_system, 422, 'Este rol es de fábrica y no se elimina.');
            abort_if(DB::table('user_roles')->where('role_id', $id)->exists(), 422, 'Todavía hay personas con este rol. Dales otro primero.');
            DB::table('roles')->where('id', $id)->delete();
            $this->audit->note('role.deleted', 'role', $id, ['name' => $role->name]);
        });
    }

    /** El personal pasa de un rol a otro. Un alumno o una familia no: su cuenta es de otra clase. */
    public function assign(string $personId, string $roleId): void
    {
        DB::transaction(function () use ($personId, $roleId): void {
            abort_if($personId === $this->person->id(), 422, 'No puedes cambiar tu propio rol. Pídelo a otro administrador.');
            $role = $this->ofStaff($roleId);
            $before = DB::table('user_roles as x')->join('roles as r', 'r.id', '=', 'x.role_id')->where('x.user_id', $personId)->lockForUpdate()->first(['x.role_id', 'r.base_role']) ?? abort(404);
            abort_unless(in_array($before->base_role, [Role::Teacher->value, Role::Administrator->value], true), 422, 'Solo se cambia el rol de docentes y administradores.');
            if ($before->role_id === $roleId) {
                return;
            }
            DB::table('user_roles')->where('user_id', $personId)->update(['role_id' => $roleId]);
            $this->audit->note('person.role_changed', 'person', $personId, ['name' => $role->name]);
        });
    }

    /** @return object{id: string, name: string, base_role: string}&stdClass */
    public function ofStaff(string $roleId): stdClass
    {
        /** @var (object{id: string, name: string, base_role: string}&stdClass)|null $role */
        $role = Str::isUuid($roleId) ? DB::table('roles')->where('id', $roleId)->whereIn('base_role', [Role::Teacher->value, Role::Administrator->value])->first(['id', 'name', 'base_role']) : null;

        return $role ?? throw ValidationException::withMessages(['role_id' => 'Elige un rol de docente o de administrador.']);
    }

    private function editable(string $id): stdClass
    {
        $role = DB::table('roles')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
        abort_if(self::isLocked($role), 422, 'Los permisos de este rol no se cambian.');
        abort_if($role->id === $this->ownRole(), 422, 'No puedes cambiar tu propio rol. Pídelo a otro administrador.');

        return $role;
    }

    private static function isLocked(stdClass $role): bool
    {
        return in_array($role->base_role, [Role::Student->value, Role::Parent->value], true) || ($role->is_system && $role->base_role === Role::Administrator->value);
    }

    private function ownRole(): ?string
    {
        $id = DB::table('user_roles')->where('user_id', $this->person->id())->value('role_id');

        return is_string($id) ? $id : null;
    }

    /** @param list<string> $permissions */
    private function grant(string $id, Role $base, array $permissions): void
    {
        $all = array_column(Permission::for($base), 'value');
        $chosen = array_values(array_intersect($all, $permissions));
        DB::table('role_permissions')->where('role_id', $id)->delete();
        // Con todo encendido no tiene límites: recibirá también lo que se agregue después
        $restricted = $chosen !== $all;
        DB::table('roles')->where('id', $id)->update(['restricted' => $restricted]);
        if ($restricted && $chosen !== []) {
            DB::table('role_permissions')->insert(array_map(fn (string $code): array => ['tenant_id' => $this->context->tenantId(), 'role_id' => $id, 'permission_code' => $code], $chosen));
        }
    }

    private static function named(callable $save): void
    {
        try {
            $save();
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['name' => 'Ya hay un rol con ese nombre.']);
        }
    }
}
