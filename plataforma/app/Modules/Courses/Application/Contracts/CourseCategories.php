<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Cómo agrupa sus cursos la institución. */
interface CourseCategories
{
    /** @return list<array{name: string, drawing: string|null}> en el orden que eligió la institución */
    public function shown(): array;
}
