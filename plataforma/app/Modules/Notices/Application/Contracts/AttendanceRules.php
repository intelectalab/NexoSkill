<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application\Contracts;

interface AttendanceRules
{
    /** @return array{arrival: bool, absence: bool} qué le avisa la institución a la familia */
    public function show(): array;
}
