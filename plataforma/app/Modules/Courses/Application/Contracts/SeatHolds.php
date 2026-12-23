<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Los cursos que están en espera para un alumno. Courses no sabe por qué: solo cuánto le deja abierto. */
interface SeatHolds
{
    /** Conserva lo que terminó; lo demás espera. */
    public const string NEW = 'NEW';

    /** Todo espera. */
    public const string ALL = 'ALL';

    /** @return array<string, self::NEW|self::ALL> por curso */
    public function of(string $studentId): array;
}
