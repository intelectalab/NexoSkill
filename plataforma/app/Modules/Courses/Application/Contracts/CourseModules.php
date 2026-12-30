<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Agregar módulos vacíos a un curso, y quitar solo los que sigan así. */
interface CourseModules
{
    /**
     * Al final del curso, en ese orden. Hace falta permiso para cambiar el curso.
     *
     * @param  list<string>  $titles
     * @return list<string> sus identificadores
     */
    public function add(string $courseId, array $titles): array;

    /**
     * Quien llama comprueba que los creó él. Uno que ya tiene algo dentro nunca se quita.
     *
     * @param  list<string>  $sectionIds
     * @return list<string> los que se quedan, porque ya tienen contenido
     */
    public function dropEmpty(string $courseId, array $sectionIds): array;
}
