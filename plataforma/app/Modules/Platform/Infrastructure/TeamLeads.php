<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Platform\Application\TeamLetter;
use App\Shared\Leads\LeadLetter;
use App\Shared\Leads\LeadSide;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

/** Las instituciones interesadas en NexoSkill. Las atiende el equipo. */
final readonly class TeamLeads implements LeadSide
{
    /** @param PlatformAdmin|null $admin nulo: llegó desde el sitio de ventas */
    public function __construct(private ?PlatformAdmin $admin = null) {}

    public function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }

    public function table(): string
    {
        return 'platform_leads';
    }

    public function tenantId(): ?string
    {
        return null;
    }

    public function me(): array
    {
        return ['id' => $this->admin?->id, 'name' => $this->admin === null ? 'El sitio de ventas' : (string) $this->admin->full_name];
    }

    public function staff(): array
    {
        /** @var array<string, string> */
        return TeamStore::who('leads')->orderBy('a.full_name')->pluck('a.full_name', 'a.id')->all();
    }

    public function zone(): string
    {
        return 'America/Lima';
    }

    /** Las crea la migración. */
    public function firstStages(): array
    {
        return [];
    }

    public function tell(array $to, string $why, string $leadId, string $lead): void
    {
        $letter = new TeamLetter($why === 'MENTION' ? 'Te mencionaron en un prospecto' : 'Te asignaron un prospecto', $lead, "/prospectos/{$leadId}", 'Abrir su ficha');
        foreach (TeamStore::who('leads')->whereIn('a.id', $to)->pluck('a.email') as $email) {
            $this->db()->afterCommit(fn () => Mail::to($email)->queue(clone $letter));
        }
    }

    public function own(): null
    {
        return null;
    }

    public function country(): ?string
    {
        return null;
    }

    public function products(): array
    {
        return [];
    }

    public function mail(string $email, string $subject, string $body): void
    {
        $letter = new LeadLetter($subject, $body, 'NexoSkill', $this->me()['name'], $this->admin?->email);
        $this->db()->afterCommit(fn () => Mail::to($email)->queue($letter));
    }
}
