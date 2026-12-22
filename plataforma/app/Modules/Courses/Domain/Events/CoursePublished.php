<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain\Events;

/** Los alumnos ya ven otra versión: lo obligatorio pudo cambiar. */
final readonly class CoursePublished
{
    public function __construct(public string $courseId) {}
}
