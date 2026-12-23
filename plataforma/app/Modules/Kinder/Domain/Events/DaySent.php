<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Domain\Events;

/** La docente envió la agenda del día a las familias. */
final readonly class DaySent
{
    /** @param list<string> $studentIds de quiénes hay algo que leer */
    public function __construct(public string $courseId, public string $day, public array $studentIds) {}
}
