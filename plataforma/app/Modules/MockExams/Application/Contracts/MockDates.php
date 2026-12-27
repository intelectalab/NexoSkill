<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Application\Contracts;

use Carbon\CarbonImmutable;

/** Los simulacros con fecha, para el calendario de quien hace la petición. */
interface MockDates
{
    /**
     * @param  string|null  $studentId  los de ese alumno, para su familia
     * @return list<array{id: string, title: string, course_id: string, opens_at: string|null, closes_at: string|null, done: bool, draft: bool}> los borradores, solo a quien los arma
     */
    public function dated(?string $studentId = null): array;

    /** Un simulacro en borrador, todavía sin áreas. Devuelve su id. */
    public function create(string $courseId, string $title, int $minutes, ?CarbonImmutable $opens, ?CarbonImmutable $closes): string;

    /** @param 'OPENS'|'CLOSES' $kind */
    public function move(string $id, string $kind, CarbonImmutable $to): void;
}
