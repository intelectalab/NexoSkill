<?php

declare(strict_types=1);

namespace App\Modules\Training\Domain\Events;

/** Se acerca o llegó la fecha de un curso asignado, o la institución lo recuerda a mano. */
final readonly class TrainingDue
{
    /**
     * @param  array<string, string>  $dueBy  hasta cuándo tiene cada persona
     * @param  bool  $renewal  lo terminó antes y su vigencia se acaba
     * @param  'SOON'|'TODAY'|'BY_HAND'  $why
     */
    public function __construct(public string $assignmentId, public string $courseId, public string $courseTitle, public array $dueBy, public bool $renewal, public string $why) {}
}
