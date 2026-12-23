<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Domain\Events;

/** El docente aceptó o no el motivo que mandó la familia. */
final readonly class ExcuseDecided
{
    public function __construct(public string $guardianId, public string $studentId, public string $sheetId, public string $date, public bool $accepted) {}
}
