<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use App\Modules\Platform\Infrastructure\TeamSide;
use App\Modules\Support\Domain\Events\TeamNeeded;
use App\Shared\Desk\TicketDesk;
use App\Shared\Desk\TicketFlow;

/** Una institución escribió: el ticket va a quien le toca del equipo, y se le avisa. */
final readonly class ReceiveTicket
{
    public function __construct(private TeamSide $side) {}

    public function handle(TeamNeeded $event): void
    {
        $this->side->db()->transaction(function () use ($event): void {
            $desk = new TicketDesk($this->side);
            $ticket = $desk->find($event->ticketId, lock: true);
            $person = $ticket->platform_assignee_id;
            if ($person === null && $event->isNew) {
                $person = (new TicketFlow($this->side->db(), true, $this->side->zone()))->receiver($ticket->platform_area_id);
                $person === null || $this->side->db()->table('support_tickets')->where('id', $ticket->id)->update(['platform_assignee_id' => $person]);
            }
            $this->side->tell($person === null ? $desk->peopleOf($ticket->platform_area_id) : [$person], $event->isNew ? 'NEW' : 'REPLY', $ticket);
        });
    }
}
