<?php

declare(strict_types=1);

namespace App\Modules\Training\Domain\Events;

/** Hoy vence un curso obligatorio y en un área todavía falta gente. Lo sabe quien responde por ella. */
final readonly class AreaBehind
{
    public function __construct(public string $assignmentId, public string $areaId, public string $areaName, public string $responsibleId, public string $courseTitle, public int $missing, public string $dueOn) {}
}
