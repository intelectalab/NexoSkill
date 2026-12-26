<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

/** Un docente compartió algo y sus alumnos ya lo ven. Una vez por publicación, traiga lo que traiga. */
final readonly class MaterialShared
{
    /** @param list<string> $titles */
    public function __construct(public string $courseId, public string $courseTitle, public array $titles) {}
}
