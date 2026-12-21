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
        /** Cambia con cada contraseña: así, cambiarla cierra las sesiones abiertas en otros equipos. */
        public string $sessionStamp,
        public bool $needsAuthorization,
    ) {}

    public function isSuspended(): bool
    {
        return ! in_array($this->status, ['ACTIVE', 'INVITED'], true);
    }

    public function canUseAccount(): bool
    {
        return $this->status === 'ACTIVE' && ! $this->needsAuthorization;
    }
}
