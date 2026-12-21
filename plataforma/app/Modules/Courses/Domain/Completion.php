<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain;

enum Completion: string
{
    /** Al abrirlo */
    case View = 'VIEW';
    /** Cuando el alumno lo marca */
    case Manual = 'MANUAL';
    /** Al terminar la actividad */
    case Submit = 'SUBMIT';
}
