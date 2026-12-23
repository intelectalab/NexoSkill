<?php

declare(strict_types=1);

namespace App\Shared\Tenancy;

/** Para quién es una institución o un curso. Decide el aspecto que ve el alumno y, en kinder, qué puede llevar un curso y si se entra con dibujos. */
enum Level: string
{
    case Kinder = 'KINDER';
    case Primary = 'PRIMARY';
    case School = 'SCHOOL';
    case Higher = 'HIGHER';
    case Academy = 'ACADEMY';
    case Center = 'CENTER';
    case Company = 'COMPANY';
}
