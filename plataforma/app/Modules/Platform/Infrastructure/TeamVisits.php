<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Shared\Desk\TicketDesk;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Mirar el aula de un cliente para ayudarlo: se pide desde su ticket y solo entra quien lo pidió, si le dicen que sí. */
final readonly class TeamVisits
{
    /** El paso del panel del equipo al aula dura lo que tarda en abrirse la pestaña. */
    private const int DOOR_MINUTES = 2;

    /** @return array{reason: string, who: string, mine: bool, asked_at: string, state: string, until: string|null}|null */
    public function of(TicketDesk $desk, PlatformAdmin $admin, string $ticketId): ?array
    {
        $visit = $this->latest($desk->find($ticketId)->id);

        return $visit === null ? null : [
            'reason' => $visit->reason, 'who' => $visit->asked_name, 'mine' => $visit->asked_by === $admin->id, 'asked_at' => $visit->asked_at, 'state' => $visit->state, 'until' => $visit->ends_at,
        ];
    }

    public function ask(TicketDesk $desk, PlatformAdmin $admin, string $ticketId, string $reason): void
    {
        $ticket = $desk->find($ticketId);
        $this->db()->transaction(function () use ($desk, $admin, $ticket, $reason): void {
            in_array($this->latest($ticket->id)?->state, ['WAITING', 'OPEN'], true) && abort(409, 'Ya hay un pedido en este ticket.');
            $id = (string) Str::uuid();
            $this->db()->table('support_visits')->insert(['id' => $id, 'tenant_id' => $ticket->tenant_id, 'ticket_id' => $ticket->id, 'asked_by' => $admin->id, 'asked_name' => $admin->full_name, 'reason' => $reason]);
            ClientPlans::audit($ticket->tenant_id, $admin->id, 'support.visit_asked', ['name' => $reason]);
            // Le llega como cualquier respuesta: con su aviso
            $desk->say($ticket->id, "Te pedimos permiso para ver tu aula durante 60 minutos. Solo podremos mirar, y nunca notas, respuestas ni datos de tus alumnos.\n\nMotivo: $reason", false, false);
        });
    }

    /** La dirección que abre el aula, una sola vez. */
    public function open(TicketDesk $desk, PlatformAdmin $admin, string $ticketId): string
    {
        $visit = $this->latest($desk->find($ticketId)->id);
        ($visit !== null && $visit->asked_by === $admin->id) || abort(404);
        $visit->state === 'OPEN' || abort(409, 'El permiso terminó. Pide otro si todavía lo necesitas.');
        $door = Str::random(48);
        $this->db()->table('support_visits')->where('id', $visit->id)->update(['door_hash' => hash('sha256', $door), 'door_until' => now()->addMinutes(self::DOOR_MINUTES)]);
        $slug = $this->db()->table('tenants')->where('id', $visit->tenant_id)->value('slug');

        return str_replace('{slug}', is_string($slug) ? $slug : '', config()->string('tenancy.institution_url'))."/ver-aula#$door";
    }

    public function close(TicketDesk $desk, string $ticketId): void
    {
        $visit = $this->latest($desk->find($ticketId)->id) ?? abort(404);
        if ($visit->closed_at === null) {
            $this->db()->table('support_visits')->where('id', $visit->id)->update(['closed_at' => now()]);
        }
    }

    private function latest(string $ticketId): ?stdClass
    {
        return $this->db()->selectOne("select *, case when closed_at is not null then 'CLOSED' when decided_at is null then 'WAITING' when not allowed then 'REFUSED' when ends_at > now() then 'OPEN' else 'ENDED' end as state
            from support_visits where ticket_id = ? order by asked_at desc limit 1", [$ticketId]);
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
