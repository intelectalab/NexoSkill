<?php

declare(strict_types=1);

namespace App\Modules\Identity\Domain;

/** Los tres roles con acceso. El apoderado no entra: su autorización la registra el administrador. */
enum Role: string
{
    case Student = 'STUDENT';
    case Teacher = 'TEACHER';
    case Administrator = 'COORDINATOR';

    public function minPasswordLength(): int
    {
        return $this === self::Student ? 8 : 10;
    }
}
