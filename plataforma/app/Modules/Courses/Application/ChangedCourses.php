<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

/** Los cursos que cambió la petición en curso. */
final class ChangedCourses
{
    /** @var array<string, true> */
    private array $ids = [];

    public function add(string $courseId): void
    {
        $this->ids[$courseId] = true;
    }

    /** @return list<string> y los olvida */
    public function take(): array
    {
        $ids = array_map(strval(...), array_keys($this->ids));
        $this->ids = [];

        return $ids;
    }
}
