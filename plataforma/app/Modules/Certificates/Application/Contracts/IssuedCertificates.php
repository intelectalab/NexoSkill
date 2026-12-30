<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application\Contracts;

/** Lo que otros módulos necesitan saber de los certificados que ya se dieron. */
interface IssuedCertificates
{
    /** Tiene el de ese curso, o uno en particular de los que da, y no se le anuló. */
    public function has(string $studentId, string $courseId, ?string $settingId = null): bool;

    /**
     * Quiénes lo tienen en cada curso, sin los anulados.
     *
     * @param  list<string>  $courseIds
     * @return array<string, list<string>>
     */
    public function holders(array $courseIds): array;
}
