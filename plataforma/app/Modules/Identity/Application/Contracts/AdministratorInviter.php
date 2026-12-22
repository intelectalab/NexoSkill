<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application\Contracts;

use Illuminate\Validation\ValidationException;

/** Para que NexoSkill dé acceso al primer administrador de una institución, o a otro si se quedó sin ninguno que pueda entrar. */
interface AdministratorInviter
{
    /**
     * @param  array<string, mixed>  $data  first_name, last_name y email
     * @return string identificador de la persona
     *
     * @throws ValidationException
     */
    public function invite(string $tenantId, array $data): string;

    /**
     * El único administrador perdió su teléfono. Le llega un correo para elegir otra contraseña y vincular otro.
     *
     * @return string identificador de la persona
     *
     * @throws ValidationException
     */
    public function forgetPhone(string $tenantId, string $email): string;
}
