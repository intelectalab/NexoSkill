<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

/** Cambió algo que los alumnos verán cuando se publique. */
final readonly class DraftChanged
{
    public function __construct(public string $courseId) {}
}
