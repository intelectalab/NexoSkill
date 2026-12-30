<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;

/** Las reglas de una tarea como las tienen los alumnos, no como están en el borrador. */
final readonly class PublishedTask
{
    public function __construct(private CourseDirectory $courses) {}

    /** @return array<string, mixed>|null null: no está publicada */
    public function rules(string $courseId, string $itemId): ?array
    {
        foreach ($this->courses->lastPublished($courseId)['sections'] ?? [] as $section) {
            foreach ($section['items'] as $item) {
                if ($item['id'] === $itemId && $item['type'] === 'TASK') {
                    return $item['content'];
                }
            }
        }

        return null;
    }
}
