<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application\Contracts;

/** Lo que otros módulos necesitan saber de los certificados que ya se dieron. */
interface IssuedCertificates
{
    /** Tiene el de ese curso y no se le anuló. */
    public function has(string $studentId, string $courseId): bool;
}
