<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Platform\Application\TeamLetter;
use App\Modules\Support\Domain\Events\QuestionAnswered;
use App\Shared\Desk\DeskSide;
use App\Shared\Desk\TicketDesk;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

/** El equipo de NexoSkill atiende a las administraciones. La base no le muestra los tickets de adentro de cada institución. */
final readonly class TeamSide implements DeskSide
{
    private const array WHY = [
        'NEW' => 'Llegó un ticket', 'REPLY' => 'Respondieron un ticket', 'ASSIGNED' => 'Te asignaron un ticket', 'MENTION' => 'Te mencionaron en una nota',
        'WARN' => 'Un ticket está por vencer', 'LATE' => 'Se venció un ticket', 'VERY_LATE' => 'Un ticket sigue vencido',
    ];

    /** @param PlatformAdmin|null $admin nulo: lo hace el sistema */
    public function __construct(private TenantContext $context, private StudentDirectory $people, private ?PlatformAdmin $admin = null) {}

    public function as(PlatformAdmin $admin): self
    {
        return new self($this->context, $this->people, $admin);
    }

    public function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }

    public function isPlatform(): bool
    {
        return true;
    }

    public function me(): ?string
    {
        return $this->admin?->id;
    }

    public function zone(): string
    {
        return 'America/Lima';
    }

    public function staff(): array
    {
        /** @var array<string, string> */
        return $this->who('support')->orderBy('a.full_name')->pluck('a.full_name', 'a.id')->all();
    }

    public function areas(): ?array
    {
        if ($this->admin === null || $this->admin->may('support.all')) {
            return null;
        }

        /** @var list<string> */
        return $this->db()->table('platform_support_area_people')->where('person_id', $this->admin->id)->pluck('area_id')->all();
    }

    public function names(string $tenantId, array $ids): array
    {
        return $ids === [] ? [] : $this->context->runForTenant($tenantId, fn (): array => $this->context->elevate(fn (): array => array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $this->people->describe($ids))));
    }

    /** Se busca por el nombre de la institución. */
    public function named(string $text): array
    {
        /** @var list<string> */
        return $this->db()->table('support_tickets as t')->join('tenants as i', 'i.id', '=', 't.tenant_id')->where('t.scope', 'PLATFORM')->where('i.name', 'ilike', '%'.addcslashes($text, '%_\\').'%')->distinct()->pluck('t.author_id')->all();
    }

    public function tell(array $to, string $why, object $ticket): void
    {
        /** @var object{id: string, number: int, subject: string, tenant_id: string} $ticket */
        // Lo vencido hace rato es para la dirección; lo que no tiene a nadie, para todos los que atienden
        $emails = match (true) {
            $why === 'VERY_LATE' => $this->who(null),
            $to === [] => $this->who('support.all'),
            default => $this->who('support')->whereIn('a.id', $to),
        };
        $client = $this->db()->table('tenants')->where('id', $ticket->tenant_id)->value('name');
        foreach ($emails->pluck('a.email') as $email) {
            $letter = new TeamLetter(self::WHY[$why].': '.TicketDesk::code($ticket->number), (is_string($client) ? "$client: " : '')."«{$ticket->subject}».", "/soporte/{$ticket->id}", 'Abrir el ticket');
            $this->db()->afterCommit(fn () => Mail::to($email)->queue($letter));
        }
    }

    public function answered(object $ticket, bool $solved): void
    {
        /** @var object{id: string, subject: string, author_id: string, tenant_id: string} $ticket */
        $this->db()->afterCommit(fn () => $this->context->runForTenant($ticket->tenant_id, fn () => event(new QuestionAnswered($ticket->id, $ticket->author_id, $ticket->subject, $solved))));
    }

    /** Las personas activas con ese permiso; sin decir cuál, los dueños. */
    private function who(?string $permission): Builder
    {
        return $this->db()->table('platform_admins as a')->where('a.status', 'ACTIVE')->whereExists(fn ($q) => $q->selectRaw('1')->from('platform_admin_roles as x')->join('platform_roles as r', 'r.id', '=', 'x.role_id')->whereColumn('x.admin_id', 'a.id')
            ->where(fn ($w) => $w->where('r.is_owner', true)->when($permission !== null, fn ($p) => $p->orWhereExists(fn ($e) => $e->selectRaw('1')->from('platform_role_permissions as rp')->whereColumn('rp.role_id', 'r.id')->where('rp.permission', $permission)))));
    }
}
