<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Domain\Events;

/** Un certificado dejó de valer. */
final readonly class CertificateRevoked
{
    public function __construct(public string $studentId, public string $courseTitle, public string $code, public string $reason) {}
}
