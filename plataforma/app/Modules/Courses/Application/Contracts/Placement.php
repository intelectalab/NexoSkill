<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

/** La sección y los cursos que pide cada fila de una lista. Quien llama ya comprobó que puede. */
interface Placement
{
    /**
     * Lo que no se puede cumplir, por fila. Una sección que no existe se creará; un curso, nunca.
     *
     * @param  array<int, array{section: string, course: string}>  $asked
     * @return array<int, list<string>>
     */
    public function problems(array $asked): array;

    /**
     * De los cursos a los que lleva la lista, los que se venden por módulos o en cuotas. Entrando así, en cuotas se abren enteros sin pagar.
     *
     * @param  array<int, array{section: string, course: string}>  $asked
     * @return list<array{title: string, how: 'MODULES'|'PARTS'}>
     */
    public function inParts(array $asked): array;

    /**
     * Las filas que no caben en los cupos de su curso, en el orden de la lista.
     *
     * @param  array<int, array{section: string, course: string}>  $asked
     * @param  array<int, string|null>  $who  por fila, la persona; null: todavía no tiene cuenta
     * @return array<int, string>
     */
    public function withoutSeat(array $asked, array $who): array;

    /**
     * @param  array<int, array{section: string, course: string}>  $asked
     * @param  array<int, string>  $who
     * @return array{sections: list<array{name: string, added: int, created: bool}>, courses: list<array{title: string, added: int}>}
     */
    public function place(array $asked, array $who, HandPay $pay = new HandPay): array;

    /**
     * El personal de una lista queda como docente de los cursos que pide su fila.
     *
     * @param  array<int, array{section: string, course: string}>  $asked
     * @param  array<int, string>  $who
     * @return list<array{title: string, added: int}>
     */
    public function teach(array $asked, array $who): array;

    /** @return list<array{id: string, title: string, role: string}> en qué cursos está una persona y con qué papel: TEACHER, ASSISTANT, TUTOR o STUDENT */
    public function whereIs(string $personId): array;

    /**
     * Qué es esa persona en ese curso: quien lo estudia no lo dicta, aunque figure en las dos listas.
     *
     * @return 'TEACHER'|'STUDENT'|null
     */
    public function roleIn(string $personId, string $courseId): ?string;

    /** @return int en cuántos cursos sigue como alumno */
    public function studies(string $personId): int;

    /** Deja de dictar todos sus cursos: ya no es del personal. */
    public function stopTeaching(string $personId): void;
}
