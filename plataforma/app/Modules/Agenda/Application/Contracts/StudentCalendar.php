<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application\Contracts;

use Carbon\CarbonImmutable;

/** El calendario de un alumno, para su familia. Quien lo pide ya comprobó que es su hijo. */
interface StudentCalendar
{
    /** @return list<array<string, mixed>> por hora, sin nada que se pueda cambiar */
    public function ofStudent(string $studentId, CarbonImmutable $from, CarbonImmutable $to): array;
}
