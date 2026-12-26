<?php

declare(strict_types=1);

namespace App\Modules\Support\Domain\Events;

/** La administración de una institución le escribió a NexoSkill: uno nuevo, o algo más en uno que ya tenía. */
final readonly class TeamNeeded
{
    public function __construct(public string $ticketId, public bool $isNew) {}
}
