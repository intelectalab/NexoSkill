<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Domain\Events;

/** Un alumno terminó el curso y recibió su certificado. */
final readonly class CertificateIssued
{
    public function __construct(public string $studentId, public string $courseTitle, public string $code) {}
}
