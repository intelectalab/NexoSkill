<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Domain\Events;

/** Alguien del curso recibió su certificado. */
final readonly class CertificateIssued
{
    /** @param bool $finished lo recibió por terminar el curso; si no, por una fecha o a mano, y puede ser un docente */
    public function __construct(public string $studentId, public string $courseTitle, public string $code, public bool $finished = true) {}
}
