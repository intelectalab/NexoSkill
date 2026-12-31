<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Courses\Application\Contracts\Placement;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Domain\Permission;
use App\Modules\Identity\Domain\Role;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Los roles de la institución. Cada uno es de un tipo (docente o administrador), que decide qué pantallas hay;
 * los permisos quitan, nunca agregan. El administrador de fábrica no se toca y nadie cambia su propio rol:
 * así siempre queda alguien que puede devolver un permiso. Una persona tiene un rol, o dos si además estudia.
 */
final readonly class Roles
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private AuditTrail $audit, private Placement $placement) {}

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        $granted = DB::table('role_permissions')->get(['role_id', 'permission_code'])->groupBy('role_id');
        $people = DB::table('user_roles')->groupBy('role_id')->selectRaw('role_id, count(*) as total')->pluck('total', 'role_id');
        $mine = $this->ownRoles();

        return array_values(DB::table('roles')->orderByRaw("array_position(array['COORDINATOR','TEACHER','STUDENT','PARENT'], base_role::text)")->orderByDesc('is_system')->orderBy('name')->get()
            ->map(function (stdClass $r) use ($granted, $people, $mine): array {
                $role = Role::from($r->base_role);
                $all = array_column(Permission::for($role), 'value');

                return [
                    'id' => $r->id, 'name' => $r->name, 'base_role' => $r->base_role, 'system' => $r->is_system, 'people' => (int) ($people[$r->id] ?? 0),
                    'locked' => self::isLocked($r), 'mine' => in_array($r->id, $mine, true),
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
            $held = $this->held($personId);
            $role = $this->ofStaff($roleId);
            $before = array_find($held, fn (stdClass $r): bool => Role::from($r->base_role)->isStaff());
            abort_if($before === null, 422, 'Solo se cambia el rol de docentes y administradores.');
            if ($before->role_id === $roleId) {
                return;
            }
            DB::table('user_roles')->where('user_id', $personId)->where('role_id', $before->role_id)->update(['role_id' => $roleId]);
            $this->audit->note('person.role_changed', 'person', $personId, ['name' => $role->name]);
        });
    }

    /**
     * Le suma el otro rol a quien ya tiene uno: docente a un alumno, o alumno a alguien del personal. El que tenía se queda.
     *
     * @param  string|null  $birthDate  la de quien pasa a estudiar, donde se exige y todavía no se sabe
     */
    public function give(string $personId, Role $role, ?string $birthDate = null): void
    {
        DB::transaction(function () use ($personId, $role, $birthDate): void {
            self::refuseIf(! (in_array($role, [Role::Teacher, Role::Student], true)), 'Aquí se da el rol de docente o el de alumno.');
            $held = $this->held($personId);
            self::refuseIf(array_any($held, fn (stdClass $r): bool => $r->base_role === Role::Parent->value), 'Es la cuenta de una familia: no lleva otro rol. Crea una cuenta aparte.');
            if (array_any($held, fn (stdClass $r): bool => Role::from($r->base_role)->isStaff() === $role->isStaff())) {
                return;
            }
            // Quien entra con un apodo o desde Moodle no demostró quién es
            $passing = $this->context->elevate(fn (): bool => DB::table('guests')->where('user_id', $personId)->exists() || DB::table('lti_people')->where('user_id', $personId)->exists());
            self::refuseIf($passing, 'Esta cuenta entra sin contraseña propia, así que no lleva otro rol. Crea una cuenta aparte.');
            self::refuseIf(DB::table('users')->where('id', $personId)->whereNull('email')->exists(), 'Primero escribe su correo y guarda: lo necesita para enseñar.');

            $birthDate === null || DB::table('learner_profiles')->where('user_id', $personId)->whereNull('birth_date')->update(['birth_date' => $birthDate]);
            $born = DB::table('learner_profiles')->where('user_id', $personId)->value('birth_date');
            if ($born === null && DB::scalar('select app.asks_birth_date()')) {
                throw ValidationException::withMessages(['birth_date' => 'Escribe su fecha de nacimiento: tu institución la pide a quien estudia.']);
            }
            self::refuseIf($born !== null && Carbon::parse((string) $born)->gt(now()->subYears(14)), 'Es menor de 14 años: no puede ser alumno y docente a la vez.');

            /** @var object{id: string, name: string} $given */
            $given = DB::table('roles')->where('base_role', $role->value)->where('is_system', true)->sole(['id', 'name']);
            DB::table('user_roles')->insert(['tenant_id' => $this->context->tenantId(), 'user_id' => $personId, 'role_id' => $given->id]);
            $this->audit->note('person.role_given', 'person', $personId, ['name' => $given->name]);
        });
    }

    /** Le quita uno de sus dos roles. Vale en su siguiente clic, aunque tenga la sesión abierta. */
    public function take(string $personId, Role $role): void
    {
        DB::transaction(function () use ($personId, $role): void {
            $held = $this->held($personId);
            $gone = array_find($held, fn (stdClass $r): bool => $r->base_role === $role->value) ?? abort(404);
            self::refuseIf(count($held) < 2, 'Es el único rol que tiene. Si ya no debe entrar, suspende su cuenta.');
            if ($role === Role::Student) {
                $courses = $this->placement->studies($personId);
                self::refuseIf($courses > 0, $courses === 1 ? 'Todavía estudia un curso. Dale de baja ahí primero.' : "Todavía estudia $courses cursos. Dale de baja ahí primero.");
            } else {
                $this->placement->stopTeaching($personId);
            }
            DB::table('user_roles')->where('user_id', $personId)->where('role_id', $gone->role_id)->delete();
            $this->audit->note('person.role_taken', 'person', $personId, ['name' => $gone->name]);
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
        abort_if(in_array($role->id, $this->ownRoles(), true), 422, 'No puedes cambiar tu propio rol. Pídelo a otro administrador.');

        return $role;
    }

    private static function isLocked(stdClass $role): bool
    {
        return in_array($role->base_role, [Role::Student->value, Role::Parent->value], true) || ($role->is_system && $role->base_role === Role::Administrator->value);
    }

    /** @return list<string> */
    private function ownRoles(): array
    {
        /** @var list<string> */
        return DB::table('user_roles')->where('user_id', $this->person->id())->pluck('role_id')->all();
    }

    /** @return list<object{role_id: string, base_role: string, name: string}&stdClass> los de una persona, sin que nadie más los cambie mientras tanto */
    private function held(string $personId): array
    {
        abort_if($personId === $this->person->id(), 422, 'No puedes cambiar tu propio rol. Pídelo a otro administrador.');
        DB::table('users')->where('id', $personId)->lockForUpdate()->exists() || abort(404);

        /** @var list<object{role_id: string, base_role: string, name: string}&stdClass> */
        return DB::table('user_roles as x')->join('roles as r', 'r.id', '=', 'x.role_id')->where('x.user_id', $personId)->get(['x.role_id', 'r.base_role', 'r.name'])->all();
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

    /** El motivo llega con su texto a la pantalla. */
    private static function refuseIf(bool $problem, string $why): void
    {
        if ($problem) {
            throw ValidationException::withMessages(['role' => $why]);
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
