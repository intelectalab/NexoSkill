<?php

declare(strict_types=1);

namespace App\Modules\Support\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use Illuminate\Support\Facades\DB;
use stdClass;

/** La administración decide si el equipo de NexoSkill puede mirar su aula, y la corta cuando quiera. */
final readonly class Visits
{
    private const int MINUTES = 60;

    public function __construct(private CurrentPerson $person, private Tickets $tickets, private AuditTrail $audit) {}

    public function decide(string $ticketId, bool $accept): void
    {
        $visit = $this->latest($ticketId) ?? abort(404);
        ($visit->decided_at === null && $visit->closed_at === null) || abort(409, 'Este pedido ya se respondió.');
        DB::transaction(function () use ($visit, $ticketId, $accept): void {
            $now = now();
            DB::table('support_visits')->where('id', $visit->id)->update(['decided_by' => $this->person->id(), 'decided_at' => $now, 'allowed' => $accept, 'ends_at' => $accept ? $now->copy()->addMinutes(self::MINUTES) : null]);
            $this->audit->note($accept ? 'support.visit_allowed' : 'support.visit_refused', 'support_visit', $visit->id, ['name' => $visit->asked_name]);
            $this->tickets->add($ticketId, $accept ? 'Acepté que vean el aula durante '.self::MINUTES.' minutos.' : 'Por ahora prefiero que no entren al aula.');
        });
    }

    public function close(string $ticketId): void
    {
        $visit = $this->latest($ticketId) ?? abort(404);
        if ($visit->closed_at === null) {
            DB::table('support_visits')->where('id', $visit->id)->update(['closed_at' => now()]);
            $this->audit->note('support.visit_closed', 'support_visit', $visit->id, ['name' => $visit->asked_name]);
        }
    }

    /** El último pedido de una consulta mía. */
    private function latest(string $ticketId): ?stdClass
    {
        $this->tickets->owns($ticketId) || abort(404);

        return Tickets::visit($ticketId);
    }
}
