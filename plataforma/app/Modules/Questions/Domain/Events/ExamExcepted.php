<?php

declare(strict_types=1);

namespace App\Modules\Questions\Domain\Events;

/** El docente le dio a alguien más tiempo, otro intento u otra fecha en un examen. */
final readonly class ExamExcepted
{
    /** @param list<string> $studentIds */
    public function __construct(public string $courseId, public string $itemId, public string $title, public array $studentIds, public int $percent, public int $attempts, public ?string $from, public ?string $to) {}
}
