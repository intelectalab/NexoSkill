<?php

declare(strict_types=1);

namespace App\Modules\Identity\Domain;

/** Una persona, como la necesita el ingreso. */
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
        /** La única cuenta de prueba que el servidor deja entrar sin el código del teléfono. */
        public bool $withoutPhone = false,
    ) {}

    /** Un rol solo quita: lo que cada tipo de cuenta alcanza lo deciden las rutas. */
    public function may(Permission $permission): bool
    {
        return $this->permissions === null || in_array($permission->value, $this->permissions, true);
    }

    public function isSuspended(): bool
    {
        return ! in_array($this->status, ['ACTIVE', 'INVITED'], true);
    }

    /** Un niño entra sin contraseña, así que su cuenta puede seguir en «invitado». Con la autorización de su familia, siempre. */
    public function canEnterByDrawing(): bool
    {
        return $this->role === Role::Student && ! $this->isSuspended() && ! $this->needsAuthorization;
    }

    /** Un administrador ve los datos de todos, también de menores: su contraseña sola no alcanza. */
    public function needsPhone(): bool
    {
        return $this->role === Role::Administrator && ! $this->withoutPhone;
    }

    public function canUseAccount(): bool
    {
        return $this->status === 'ACTIVE' && ! $this->needsAuthorization && ! ($this->needsPhone() && $this->phoneSecret === null);
    }
}
