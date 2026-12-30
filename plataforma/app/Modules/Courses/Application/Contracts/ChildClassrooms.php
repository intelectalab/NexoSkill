<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** Qué es de kinder, para el ingreso con dibujos y la pantalla de los niños. */
interface ChildClassrooms
{
    /**
     * Las secciones de kinder que quien hace la petición puede abrir: el administrador, todas; el docente,
     * las que están en un curso que dicta. Una sección con algún curso de otro nivel no cuenta.
     *
     * @return array<string, string> nombre por sección
     */
    public function manageable(): array;

    /** @return list<array{id: string, name: string, courses: list<string>, children: list<string>}> esas mismas secciones, con sus cursos y sus niños */
    public function rooms(): array;

    /** ¿Todo lo que tiene ese alumno es de kinder? */
    public function isChild(string $studentId): bool;

    /**
     * Quiénes de ellos entran a la pantalla de los niños, donde no hay anuncios ni nada que confirmar.
     *
     * @param  list<string>  $studentIds
     * @return list<string>
     */
    public function children(array $studentIds): array;

    /** No ve precios ni compra: es de kinder, o su institución es de primaria. Compra la familia. */
    public function isKeptFromPrices(string $studentId): bool;

    /** @return array<string, string> sus secciones, por identificador */
    public function roomsOf(string $studentId): array;

    public function isKinderCourse(string $courseId): bool;

    /**
     * Cuáles de esos cursos son de kinder.
     *
     * @param  list<string>  $courseIds
     * @return list<string>
     */
    public function kinderOf(array $courseIds): array;
}
