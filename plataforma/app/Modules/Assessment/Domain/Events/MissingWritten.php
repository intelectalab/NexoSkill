<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Domain\Events;

/** El docente les escribió a quienes todavía no entregan una tarea o un cuestionario. */
final readonly class MissingWritten
{
    /** @param list<string> $studentIds */
    public function __construct(public string $courseId, public string $itemId, public string $title, public array $studentIds, public string $text) {}
}
