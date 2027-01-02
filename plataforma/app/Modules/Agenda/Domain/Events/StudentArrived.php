<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Domain\Events;

/** Un alumno quedó como presente hoy, a tiempo o tarde. «at»: cuándo lo supo el servidor, en ISO 8601. */
final readonly class StudentArrived
{
    public function __construct(public string $courseId, public string $sheetId, public string $studentId, public string $at, public bool $late) {}
}
