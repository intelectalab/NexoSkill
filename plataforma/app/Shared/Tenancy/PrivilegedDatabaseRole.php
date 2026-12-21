<?php

declare(strict_types=1);

namespace App\Shared\Tenancy;

use RuntimeException;

final class PrivilegedDatabaseRole extends RuntimeException
{
    public function __construct(string $role)
    {
        parent::__construct("La aplicación entró a la base como «{$role}», que no respeta la separación entre instituciones. Usa nexo_app.");
    }
}
