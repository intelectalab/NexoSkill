<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Cómo agrupa sus cursos la institución. Una categoría puede tener otras dentro, un solo nivel: elegirla las incluye. */
interface CourseCategories
{
    /** @return list<array{name: string, drawing: string|null, parent: string|null}> en el orden que eligió la institución; `parent`: el nombre de la que la contiene */
    public function shown(): array;

    /** @return list<array{id: string, name: string, path: string, parent: string|null, drawing: string|null, courses: int}> `path`: «Ciencias › Química»; `courses`: solo los suyos */
    public function all(): array;

    /**
     * Los cursos publicados de cada categoría y de las que tiene dentro. La que no existe no viene.
     *
     * @param  list<string>  $ids
     * @return array<string, list<string>>
     */
    public function published(array $ids): array;

    /** @return list<string> los alumnos que hoy están en algún curso de esa categoría o de las que tiene dentro, cada uno una vez */
    public function students(string $id): array;

    /** @return list<string> los nombres de esa categoría y de las que tiene dentro */
    public function within(string $name): array;
}
