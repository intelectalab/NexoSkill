<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Domain\Events;

/** Cambió la fecha de un simulacro que los alumnos ya veían. */
final readonly class MockMoved
{
    /** @param 'OPENS'|'CLOSES' $kind qué fecha */
    public function __construct(public string $mockId, public string $title, public string $courseId, public string $kind, public ?string $from, public string $to) {}
}
