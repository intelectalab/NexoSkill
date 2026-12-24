<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application\Contracts;

/** Quien hace la petición, para los módulos que no son Identity. Solo existe en rutas con «person». */
interface CurrentPerson
{
    public function id(): string;

    /** STUDENT, TEACHER o COORDINATOR */
    public function role(): string;

    public function isAdministrator(): bool;

    /** Si su rol permite eso. Para lo que depende de los datos: una ruta entera se protege con «may». */
    public function may(string $permission): bool;
}
