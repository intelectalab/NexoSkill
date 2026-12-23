<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Application\Contracts;

/** Los simulacros con fecha, para el calendario de quien hace la petición. */
interface MockDates
{
    /** @return list<array{id: string, title: string, course_id: string|null, opens_at: string|null, closes_at: string|null, done: bool}> */
    public function dated(): array;
}
