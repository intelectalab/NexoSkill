<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Domain\Events;

/** El docente dio más plazo en una tarea. En un trabajo en grupo, «studentIds» trae a todo el grupo. */
final readonly class DeadlineExtended
{
    /** @param list<string> $studentIds */
    public function __construct(public string $courseId, public string $itemId, public string $title, public array $studentIds, public string $from, public string $to) {}
}
