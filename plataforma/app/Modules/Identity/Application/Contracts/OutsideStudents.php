<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application\Contracts;

/** Alumnos que llegan desde otra plataforma: sin correo, sin documento y sin contraseña. */
interface OutsideStudents
{
    /** @return string quién es aquí */
    public function add(string $firstName, string $lastName): string;
}
