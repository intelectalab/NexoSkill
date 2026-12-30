<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Cómo agrupa sus cursos la institución. */
interface CourseCategories
{
    /** @return list<array{name: string, drawing: string|null}> en el orden que eligió la institución */
    public function shown(): array;

    /** @return list<array{id: string, name: string, drawing: string|null, courses: int}> */
    public function all(): array;

    /**
     * Los cursos publicados de cada categoría. La que no existe no viene.
     *
     * @param  list<string>  $ids
     * @return array<string, list<string>>
     */
    public function published(array $ids): array;

    /** @return list<string> los alumnos que hoy están en algún curso de esa categoría, cada uno una vez */
    public function students(string $id): array;
}
