<?php

declare(strict_types=1);

namespace App\Shared\Tenancy;

/** Para quién es una institución o un curso. Decide el aspecto que ve el alumno; nunca un permiso. */
enum Level: string
{
    case Kinder = 'KINDER';
    case School = 'SCHOOL';
    case Higher = 'HIGHER';
}
