<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Los cursos gratuitos: cualquiera de la institución se inscribe por su cuenta. */
interface OpenCourses
{
    /** @return array<string, bool> por curso: si pide su clave. Uno que está a la venta no aparece */
    public function open(): array;
}
