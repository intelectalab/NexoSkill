<?php

declare(strict_types=1);

namespace App\Modules\Identity\Domain;

/** Los cuatro roles con acceso. El apoderado solo mira, y solo a los alumnos que la institución le confirmó. */
enum Role: string
{
    case Student = 'STUDENT';
    case Teacher = 'TEACHER';
    case Administrator = 'COORDINATOR';
    case Parent = 'PARENT';

    public function minPasswordLength(): int
    {
        return $this === self::Student ? 8 : 10;
    }
}
