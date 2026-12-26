<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application\Contracts;

use Illuminate\Validation\ValidationException;

/** La primera persona de un aula que alguien abrió por su cuenta. Su correo ya está comprobado. */
interface AccountOpener
{
    /**
     * Crea a la persona con su contraseña y da un permiso de un solo uso para entrar.
     *
     * @param  array{first_name: string, last_name: string, email: string}  $data
     * @param  'TEACHER'|'COORDINATOR'  $role
     * @return string lo que va en la dirección de entrada
     *
     * @throws ValidationException
     */
    public function open(string $tenantId, array $data, string $role, string $password): string;

    /**
     * Antes de crear nada: si esa contraseña sirve.
     *
     * @param  array{first_name: string, last_name: string, email: string}  $data
     * @param  'TEACHER'|'COORDINATOR'  $role
     *
     * @throws ValidationException
     */
    public function check(array $data, string $role, string $password): void;
}
