<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Domain\Events;

/** Cambiaron las marcas de un curso: donde la asistencia vale nota, a alguien le pudo cambiar el promedio. */
final readonly class AttendanceChanged
{
    public function __construct(public string $courseId) {}
}
