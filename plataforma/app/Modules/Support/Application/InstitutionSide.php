<?php

declare(strict_types=1);

namespace App\Modules\Support\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Support\Domain\Events\QuestionAnswered;
use App\Modules\Support\Domain\Events\TicketNeedsStaff;
use App\Shared\Desk\DeskSide;
use App\Shared\Desk\TicketDesk;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;

/** La administración de la institución atiende a sus alumnos, docentes y familias. */
final readonly class InstitutionSide implements DeskSide
{
    /** Con qué áreas empieza una institución. Las cambia cuando quiera. */
    private const array AREAS = ['Técnica' => '{ACCOUNT,OTHER}', 'Pagos' => '{PAYMENTS}', 'Capacitación' => '{COURSES,GRADES,CERTIFICATES}', 'Ventas' => '{}'];

    public function __construct(private TenantContext $context, private StudentDirectory $people) {}

    public function ready(): self
    {
        $this->context->elevate(function (): void {
            if (! DB::table('support_areas')->exists()) {
                $position = 0;
                DB::table('support_areas')->insertOrIgnore(array_map(function (string $name, string $topics) use (&$position): array {
                    return ['tenant_id' => $this->context->tenantId(), 'name' => $name, 'topics' => $topics, 'position' => ++$position];
                }, array_keys(self::AREAS), self::AREAS));
            }
        });

        return $this;
    }

    public function db(): Connection
    {
        return DB::connection(TenantContext::CONNECTION);
    }

    public function isPlatform(): bool
    {
        return false;
    }

    public function me(): ?string
    {
        return $this->context->userId();
    }

    public function zone(): string
    {
        $zone = $this->context->elevate(fn (): mixed => DB::table('tenant_settings')->value('timezone'));

        return is_string($zone) ? $zone : 'America/Lima';
    }

    public function staff(): array
    {
        return $this->names('', $this->people->administratorsWho('support.manage'));
    }

    /** En una institución, quien atiende ve todos: el área dice a quién se le avisa. */
    public function areas(): ?array
    {
        return null;
    }

    public function names(string $tenantId, array $ids): array
    {
        $names = $this->context->elevate(fn (): array => array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $this->people->describe($ids)));
        asort($names);

        return $names;
    }

    public function named(string $text): array
    {
        return array_merge(...array_map(fn (string $role): array => array_column($this->people->search($text, $role, 200), 'id'), ['STUDENT', 'TEACHER', 'PARENT']));
    }

    public function tell(array $to, string $why, object $ticket): void
    {
        /** @var object{id: string, number: int, subject: string, author_id: string} $ticket */
        $from = $this->names('', [$ticket->author_id])[$ticket->author_id] ?? '';
        DB::afterCommit(fn () => event(new TicketNeedsStaff($ticket->id, TicketDesk::code($ticket->number), $ticket->subject, $to, $why, $from)));
    }

    public function answered(object $ticket, bool $solved): void
    {
        /** @var object{id: string, subject: string, author_id: string} $ticket */
        DB::afterCommit(fn () => event(new QuestionAnswered($ticket->id, $ticket->author_id, $ticket->subject, $solved)));
    }
}
