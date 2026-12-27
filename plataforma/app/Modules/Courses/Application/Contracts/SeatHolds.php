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

    /** Todo espera, por lo que se paga cada mes. */
    public const string MONTH = 'MONTH';

    /** @return array<string, self::NEW|self::ALL|self::MONTH> por curso */
    public function of(string $studentId): array;

    /**
     * @param  list<string>  $courseIds
     * @return list<string> los que están a la venta: a esos se entra pagando
     */
    public function sold(array $courseIds): array;
}
