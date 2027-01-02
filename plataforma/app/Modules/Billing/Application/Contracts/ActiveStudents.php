<?php

declare(strict_types=1);

namespace App\Modules\Billing\Application\Contracts;

use Illuminate\Database\Connection;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** Los alumnos que entraron en cada mes: lo que se compara con el plan y se revisa antes de facturar. */
interface ActiveStudents
{
    /** Un mes en una dirección: «2027-01». Se mira en el controlador, después del permiso: a quien no le toca se le responde que no puede, no que no existe. */
    public const string MONTH = '/^20[0-9]{2}-(0[1-9]|1[0-2])$/D';

    /** @return list<array{month: string, students: int, unnamed: int}> «unnamed»: los que ya se eliminaron; siguen en el total. Del más nuevo al más antiguo; el primero es el que corre */
    public function months(Connection $db, string $tenant): array;

    /** Un Excel con sus nombres, y cuántos ya no lo tienen. */
    public function sheet(Connection $db, string $tenant, string $month): BinaryFileResponse;
}
