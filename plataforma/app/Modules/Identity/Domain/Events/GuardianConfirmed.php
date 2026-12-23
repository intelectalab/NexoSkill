<?php

declare(strict_types=1);

namespace App\Modules\Identity\Domain\Events;

/** La institución comprobó que esa persona es la madre, el padre o el tutor del alumno. */
final readonly class GuardianConfirmed
{
    public function __construct(public string $guardianId, public string $guardianName, public string $studentId, public string $studentName) {}
}
