<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Domain\Events;

/** Un simulacro quedó a la vista de sus alumnos. */
final readonly class MockPublished
{
    /** @param string|null $courseId null: para todos los alumnos */
    public function __construct(public string $mockId, public string $title, public ?string $courseId, public bool $open) {}
}
