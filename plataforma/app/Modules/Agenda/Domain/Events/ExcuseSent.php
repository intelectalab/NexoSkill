<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Domain\Events;

/** Una familia mandó el motivo de una falta. */
final readonly class ExcuseSent
{
    public function __construct(public string $courseId, public string $sheetId, public string $studentId, public string $date) {}
}
