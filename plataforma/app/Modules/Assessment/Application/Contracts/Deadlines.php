<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application\Contracts;

use DateTimeInterface;

/**
 * Lo que está por cerrar en los cursos publicados y en qué va cada quien. No comprueba quién pregunta: es para los avisos.
 *
 * @phpstan-type Person array{due: string, state: 'NONE'|'STARTED'|'DONE', answered: int, minutes: int|null, attempts: int|null}
 * @phpstan-type Deadline array{id: string, course_id: string, course: string, title: string, kind: 'TASK'|'QUIZ'|'OTHER', opens_at: string|null, closes_at: string|null, late: 'NO'|'YES'|'PENALTY', total: int|null, minutes: int|null, people: array<string, Person>}
 */
interface Deadlines
{
    /**
     * Lo que cierra en ese tramo para todos o para alguien con más plazo.
     *
     * @return list<Deadline> «closes_at» es la fecha de todos; «due» de cada persona, la suya. «minutes» del elemento, lo que tardaron sus compañeros; los de la persona, los que tiene para rendir
     */
    public function between(DateTimeInterface $from, DateTimeInterface $to): array;

    /** @return Deadline|null uno solo, tenga fecha o no. Null: no está publicado */
    public function of(string $courseId, string $itemId): ?array;

    /** @return list<Deadline> los exámenes que se abrieron en ese tramo */
    public function opened(DateTimeInterface $from, DateTimeInterface $to): array;

    /**
     * Cómo salió algo que ya cerró.
     *
     * @return array{average: string|null, waiting: int, hardest: array{number: int, failed: int}|null} «average», en la escala del curso; «number», el de la pregunta como la puso el docente
     */
    public function outcome(string $courseId, string $itemId): array;

    /** @param list<string> $courseIds */
    public function oldestUngraded(array $courseIds): ?string;
}
