<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use Illuminate\Database\Connection;

/** De quién son los prospectos: de una institución o de NexoSkill. Lo demás del CRM es igual para los dos. */
interface LeadSide
{
    public function db(): Connection;

    /** «sales_leads» o «platform_leads»; las demás tablas empiezan con ese nombre. */
    public function table(): string;

    /** Nulo: los de NexoSkill. */
    public function tenantId(): ?string;

    /** @return array{id: string|null, name: string} quien hace el cambio; sin id si llegó desde la web */
    public function me(): array;

    /** @return array<string, string> el nombre de cada uno que puede atender */
    public function staff(): array;

    public function zone(): string;

    /** @return list<array{name: string, kind: string, chance: int}> con qué etapas empieza */
    public function firstStages(): array;

    /**
     * Le avisa a quien mencionaron en una nota o le asignaron un prospecto.
     *
     * @param  list<string>  $to
     * @param  'MENTION'|'ASSIGNED'  $why
     */
    public function tell(array $to, string $why, string $leadId, string $lead): void;

    /** Un correo para el prospecto. La respuesta le llega a quien lo escribió. */
    public function mail(string $email, string $subject, string $body): void;
}
