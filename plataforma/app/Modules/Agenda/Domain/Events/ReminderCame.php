<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Domain\Events;

/** Llegó la hora de un recordatorio que alguien se puso. */
final readonly class ReminderCame
{
    public function __construct(public string $id, public string $userId, public string $title) {}
}
