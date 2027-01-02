<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Domain\Events;

/** La lista de un día quedó cerrada: se sabe quién faltó sin justificar. Puede repetirse si el docente la corrige el mismo día. */
final readonly class AttendanceClosed
{
    /** @param list<string> $absentStudentIds */
    public function __construct(public string $courseId, public string $sheetId, public array $absentStudentIds) {}
}
