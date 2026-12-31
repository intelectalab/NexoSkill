<?php

declare(strict_types=1);

namespace App\Modules\Identity\Domain;

/**
 * Una persona, como la necesita el ingreso. Puede tener dos roles: uno del personal y el de alumno. En cada petición
 * actúa con uno solo, el de `role`; los permisos y todo lo que puede ver salen de ese.
 *
 * @phpstan-type Given array{role: Role, name: string, permissions: list<string>|null}
 */
final readonly class Person
{
    public function __construct(
        public string $id,
        public string $firstName,
        public string $lastName,
        public ?string $email,
        public Role $role,
        public string $status,
        public ?string $passwordHash,
        /** Cambia con cada contraseña y cada teléfono: así, cambiarlos cierra las sesiones abiertas en otros equipos. */
        public string $sessionStamp,
        public bool $needsAuthorization,
        /** Cifrado. Null: todavía no vinculó su teléfono. */
        public ?string $phoneSecret,
        public string $roleName = '',
        /** @var list<string>|null null: su rol no tiene límites */
        public ?array $permissions = null,
        /** El servidor la deja entrar sin el código del teléfono: a ella sola o a todas. */
        public bool $withoutPhone = false,
        /** @var list<Given> todos los suyos, el del personal primero */
        public array $roles = [],
    ) {}

    public function has(Role $role): bool
    {
        return $this->role === $role || array_any($this->roles, fn (array $r): bool => $r['role'] === $role);
    }

    public function hasSeveralRoles(): bool
    {
        return count($this->roles) > 1;
    }

    /** La misma persona con otro de sus roles. Null si no lo tiene: aquí nadie gana uno. */
    public function as(Role $role): ?self
    {
        if ($this->role === $role) {
            return $this;
        }
        $given = array_find($this->roles, fn (array $r): bool => $r['role'] === $role);

        return $given === null ? null : $this->with($given, $this->roles);
    }

    /** Con el rol de ahora y ningún otro: para quien entró sin demostrar que la cuenta es suya. */
    public function alone(): self
    {
        return $this->hasSeveralRoles() ? $this->with(['role' => $this->role, 'name' => $this->roleName, 'permissions' => $this->permissions], []) : $this;
    }

    /**
     * @param  Given  $given
     * @param  list<Given>  $roles
     */
    private function with(array $given, array $roles): self
    {
        return new self($this->id, $this->firstName, $this->lastName, $this->email, $given['role'], $this->status, $this->passwordHash, $this->sessionStamp,
            $this->needsAuthorization, $this->phoneSecret, $given['name'], $given['permissions'], $this->withoutPhone, $roles);
    }

    /** Con dos roles vale la regla más exigente. */
    public function minPasswordLength(): int
    {
        return max($this->role->minPasswordLength(), 0, ...array_map(fn (array $r): int => $r['role']->minPasswordLength(), $this->roles));
    }

    /** Un rol solo quita: lo que cada tipo de cuenta alcanza lo deciden las rutas. */
    public function may(Permission $permission): bool
    {
        return $this->permissions === null || in_array($permission->value, $this->permissions, true);
    }

    public function isSuspended(): bool
    {
        return ! in_array($this->status, ['ACTIVE', 'INVITED'], true);
    }

    /** Un niño entra sin contraseña y nadie del personal lo es, así que su cuenta puede seguir en «invitado». Con la autorización de su familia, siempre. */
    public function canEnterByDrawing(): bool
    {
        return $this->role === Role::Student && ! $this->hasSeveralRoles() && ! $this->isSuspended() && ! $this->needsAuthorization;
    }

    /** Un administrador ve los datos de todos, también de menores: su contraseña sola no alcanza. */
    public function needsPhone(): bool
    {
        return $this->has(Role::Administrator) && ! $this->withoutPhone;
    }

    public function canUseAccount(): bool
    {
        return $this->status === 'ACTIVE' && ! $this->needsAuthorization && ! ($this->needsPhone() && $this->phoneSecret === null);
    }
}
