<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Domain;

/** Las áreas del nivel inicial en el currículo nacional. */
enum Area: string
{
    case Personal = 'PERSONAL';
    case Motor = 'MOTOR';
    case Language = 'LANGUAGE';
    case Math = 'MATH';
    case Science = 'SCIENCE';
}
