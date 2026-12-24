<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Domain\Permission;
use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Domain\Role;

/**
 * Lee a la persona en cada llamada, no al crearse: Laravel arma los controladores antes de
 * correr el middleware que la identifica, y en un proceso largo los reutiliza entre peticiones.
 */
final class RequestPerson implements CurrentPerson
{
    public function id(): string
    {
        return $this->person()->id;
    }

    public function role(): string
    {
        return $this->person()->role->value;
    }

    public function isAdministrator(): bool
    {
        return $this->person()->role === Role::Administrator;
    }

    public function may(string $permission): bool
    {
        return $this->person()->may(Permission::from($permission));
    }

    private function person(): Person
    {
        $person = request()->attributes->get(Person::class);

        return $person instanceof Person ? $person : abort(401);
    }
}
