<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application\Contracts;

use Carbon\CarbonImmutable;

/** Lo del curso que tiene fecha, para verlo, crearlo y moverlo desde el calendario. */
interface DatedItems
{
    /**
     * Los cursos que edita quien hace la petición y sus módulos.
     *
     * @return list<array{id: string, title: string, mode: string, sections: list<array{id: string, title: string}>}>
     */
    public function places(): array;

    /**
     * Lo que todavía está solo en el borrador de esos cursos. Lo oculto no se cuenta.
     *
     * @return list<array{course_id: string, course: string, id: string, title: string, type: string, opens_at: string|null, closes_at: string|null, due_at: string|null}>
     */
    public function drafts(): array;

    /**
     * Cuándo empiezan y terminan.
     *
     * @param  list<string>  $courseIds
     * @return list<array{id: string, starts_on: string|null, ends_on: string|null}>
     */
    public function terms(array $courseIds): array;

    /**
     * Crea una tarea, un cuestionario o una clase en el borrador, con lo que se sabe al ponerle fecha. Repetido, uno por semana.
     *
     * @param  array{type: 'TASK'|'QUIZ'|'LIVE', title: string, section_id: string|null, opens_at: CarbonImmutable|null, closes_at: CarbonImmutable|null, minutes: int, url: string, text: string, times: int}  $item
     * @return string el primero
     */
    public function create(string $courseId, array $item): string;

    /**
     * Le cambia la fecha en el borrador y, si ya se publicó, también en lo que ven los alumnos. Nada más del borrador se publica.
     *
     * @param  'OPENS'|'CLOSES'|'DUE'|'CLASS'  $kind
     */
    public function move(string $courseId, string $itemId, string $kind, CarbonImmutable $to): void;
}
