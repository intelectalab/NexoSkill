<?php

declare(strict_types=1);

namespace App\Modules\Ai\Domain\Events;

/** Lo que un alumno le escribió a la IA puede ser una señal de riesgo. No lleva lo que escribió: quien recibe el aviso habla con él. */
final readonly class StudentAtRisk
{
    /** @param list<string> $to a quiénes se avisa */
    public function __construct(public string $studentId, public ?string $courseId, public array $to) {}
}
