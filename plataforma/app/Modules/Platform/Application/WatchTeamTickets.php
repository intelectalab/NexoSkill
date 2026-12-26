<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use App\Modules\Platform\Infrastructure\TeamSide;
use App\Shared\Desk\TicketDesk;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Los plazos de lo que las instituciones le preguntan a NexoSkill. */
final class WatchTeamTickets implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 120;

    public int $tries = 1;

    public int $uniqueFor = 300;

    public function handle(TeamSide $side): void
    {
        $side->db()->transaction(fn () => (new TicketDesk($side))->watch());
    }
}
