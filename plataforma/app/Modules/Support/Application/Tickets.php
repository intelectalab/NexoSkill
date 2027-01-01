<?php

declare(strict_types=1);

namespace App\Modules\Support\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\DatedItems;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Support\Domain\Events\TeamNeeded;
use App\Shared\Desk\Secrets;
use App\Shared\Desk\TicketDesk;
use App\Shared\Desk\TicketFlow;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Lo que ve quien pregunta. Alumnos, docentes y familias le preguntan a la administración de su institución; la
 * administración, al equipo de NexoSkill. Aquí nunca llega una nota interna ni quién lo atiende.
 */
final readonly class Tickets
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private InstitutionSide $side, private CourseDirectory $courses, private DatedItems $dated) {}

    public function count(): int
    {
        return DB::table('support_tickets')->where('author_id', $this->person->id())->whereNull('merged_into')->count();
    }

    /** @return list<array<string, mixed>> */
    public function mine(): array
    {
        return array_values(DB::table('support_tickets')->where('author_id', $this->person->id())->whereNull('merged_into')->orderByDesc('last_at')->limit(100)->get()->map(self::shown(...))->all());
    }

    /** @return array{areas: list<array{id: string, name: string}>, courses: list<array{id: string, title: string}>} lo que se elige al preguntar */
    public function choices(): array
    {
        return [
            // A su institución se le pregunta por tema; a NexoSkill, directamente a un área
            'areas' => $this->person->isAdministrator() ? array_values(DB::table('platform_support_areas')->orderBy('position')->get(['id', 'name'])->map(fn (stdClass $a): array => ['id' => $a->id, 'name' => $a->name])->all()) : [],
            'courses' => $this->myCourses(),
        ];
    }

    /** @param array{subject: string, topic: string, area_id: string|null, impact: string|null, course_id: string|null, raised_from: string|null, body: string, browser: string|null, page: string|null} $in */
    public function ask(array $in): string
    {
        TicketDesk::checkAttachments($in['body']);
        $toTeam = $this->person->isAdministrator();
        $title = $in['course_id'] === null ? null : (array_column($this->myCourses(), 'title', 'id')[$in['course_id']] ?? throw ValidationException::withMessages(['course_id' => 'Elige uno de tus cursos.']));
        $id = (string) Str::uuid();
        $this->side->ready();
        DB::transaction(function () use ($id, $in, $toTeam, $title): void {
            $flow = $this->flow($toTeam);
            $priority = $in['impact'] === null ? 'MEDIUM' : TicketFlow::IMPACTS[$in['impact']];
            $prefix = $flow->prefix();
            [$area, $receiver, $number] = $this->context->elevate(function () use ($in, $toTeam, $flow, $prefix): array {
                $areaId = $toTeam && $in['area_id'] !== null ? $in['area_id']
                    : (DB::table("{$prefix}support_areas")->whereRaw('? = any (topics)', [$in['topic']])->value('id') ?? DB::table("{$prefix}support_areas")->orderBy('position')->value('id'));
                $area = $flow->area(is_string($areaId) ? $areaId : null) ?? throw ValidationException::withMessages(['area_id' => 'Elige un área.']);

                // Quién lo recibe en NexoSkill lo decide su equipo
                return [$area, $toTeam ? null : $flow->receiver($area->id), $toTeam ? (int) DB::scalar("select nextval('platform_ticket_number')") : TicketDesk::number($this->side)];
            });
            if ($in['raised_from'] !== null && ! DB::table('support_tickets')->where('id', $in['raised_from'])->where('scope', 'INSTITUTION')->exists()) {
                abort(404);
            }
            DB::table('support_tickets')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'scope' => $toTeam ? 'PLATFORM' : 'INSTITUTION', 'author_id' => $this->person->id(), 'number' => $number, 'created_at' => now(), 'last_at' => now(),
                'subject' => $in['subject'], 'topic' => $in['topic'], 'impact' => $in['impact'], 'priority' => $priority, $flow->column('area_id') => $area->id, $flow->column('assignee_id') => $receiver,
                'course_id' => $in['course_id'], 'course_title' => $title, 'raised_from' => $toTeam ? $in['raised_from'] : null, 'browser' => $in['browser'], 'page' => $in['page'], ...$flow->running($area, $priority)]);
            $this->say($id, $in['body']);
            if ($toTeam) {
                $in['raised_from'] === null || $this->raised($in['raised_from'], $number);
                DB::afterCommit(fn () => event(new TeamNeeded($id, isNew: true)));
            } else {
                $this->tellDesk($id, 'NEW');
            }
        });

        return $id;
    }

    /** Lo que agrega quien preguntó. Uno resuelto hace poco se abre otra vez. */
    public function add(string $id, string $body): void
    {
        TicketDesk::checkAttachments($body);
        DB::transaction(function () use ($id, $body): void {
            $ticket = $this->own($id, lock: true);
            if (! self::canWrite($ticket)) {
                abort(409, 'Esta consulta ya se cerró. Haz una nueva.');
            }
            $this->say($id, $body);
            $waiting = in_array($ticket->status, TicketFlow::OPEN, true);
            $flow = $this->flow($ticket->scope === 'PLATFORM');
            $reopened = $ticket->status === 'SOLVED';
            $clock = $waiting ? [] : $this->context->elevate(fn (): array => $flow->running($flow->area($ticket->{$flow->column('area_id')}), $ticket->priority, $reopened ? null : $ticket->minutes_left));
            $next = $waiting ? $ticket->status : ($ticket->{$flow->column('assignee_id')} === null || $reopened ? 'OPEN' : 'IN_PROGRESS');
            DB::table('support_tickets')->where('id', $id)->update([...$clock, 'status' => $next, 'last_at' => now(), 'author_unread' => false, ...($reopened ? ['solved_at' => null, 'rating' => null, 'rating_note' => null] : [])]);
            $reopened && $flow->note($ticket, null, 'REOPENED');
            // No se repite el aviso mientras siga esperando
            if (! $waiting) {
                $ticket->scope === 'PLATFORM' ? DB::afterCommit(fn () => event(new TeamNeeded($id, isNew: false))) : $this->tellDesk($id, 'REPLY');
            }
        });
    }

    public function solved(string $id): void
    {
        $ticket = $this->own($id);
        if (! in_array($ticket->status, ['SOLVED', 'CLOSED'], true)) {
            $flow = $this->flow($ticket->scope === 'PLATFORM');
            DB::table('support_tickets')->where('id', $id)->update([...$flow->stopped(null), 'status' => 'SOLVED', 'solved_at' => now(), 'author_unread' => false]);
            $flow->note($ticket, null, 'STATUS', $ticket->status, 'SOLVED');
        }
    }

    public function rate(string $id, int $rating, ?string $note): void
    {
        $ticket = $this->own($id);
        in_array($ticket->status, ['SOLVED', 'CLOSED'], true) || abort(409, 'Primero tiene que resolverse.');
        DB::table('support_tickets')->where('id', $id)->update(['rating' => $rating, 'rating_note' => $note]);
        $this->flow($ticket->scope === 'PLATFORM')->note($ticket, null, 'RATED', null, (string) $rating);
    }

    public function owns(string $id): bool
    {
        return $this->person->isAdministrator() && $this->own($id)->scope === 'PLATFORM';
    }

    /** El último pedido de NexoSkill para ver el aula desde este ticket. */
    public static function visit(string $id): ?stdClass
    {
        /** @var stdClass|null */
        return DB::table('support_visits')->where('ticket_id', $id)->orderByDesc('asked_at')->first(['id', 'asked_name', 'reason', 'asked_at', 'decided_at', 'allowed', 'ends_at', 'closed_at']);
    }

    /** @return array{who: string, reason: string, state: string, until: string|null}|null */
    private static function shownVisit(stdClass $ticket): ?array
    {
        $visit = $ticket->scope === 'PLATFORM' ? self::visit($ticket->id) : null;

        return $visit === null ? null : ['who' => $visit->asked_name, 'reason' => $visit->reason, 'until' => $visit->ends_at, 'state' => match (true) {
            $visit->closed_at !== null => 'CLOSED',
            $visit->decided_at === null => 'WAITING',
            ! $visit->allowed => 'REFUSED',
            Carbon::parse($visit->ends_at)->isFuture() => 'OPEN',
            default => 'ENDED',
        }];
    }

    /** @return array<string, mixed> */
    public function openMine(string $id): array
    {
        $ticket = $this->own($id);
        if ($ticket->merged_into !== null) {
            return $this->openMine($ticket->merged_into);
        }
        $ticket->author_unread && DB::table('support_tickets')->where('id', $id)->update(['author_unread' => false]);
        $flow = $this->flow($ticket->scope === 'PLATFORM');
        $area = $this->context->elevate(fn (): ?stdClass => $flow->area($ticket->{$flow->column('area_id')}));

        return [...self::shown($ticket), 'area' => $area?->name, 'course' => $ticket->course_title, 'browser' => $ticket->browser, 'rating' => $ticket->rating, 'can_write' => self::canWrite($ticket), 'visit' => self::shownVisit($ticket),
            'answer_hours' => in_array($ticket->status, TicketFlow::OPEN, true) && $ticket->first_answer_at === null ? TicketFlow::hours($area, $ticket->priority) : null, 'messages' => $this->messages($ticket)];
    }

    /**
     * Para el panel: los últimos tickets y cuánto se tarda en dar la primera respuesta, en los últimos 90 días.
     *
     * @return array{waiting: int, minutes: int|null, latest: list<array<string, mixed>>}
     */
    public function recent(): array
    {
        $mine = fn () => DB::table('support_tickets')->where('scope', 'INSTITUTION')->whereNull('merged_into');
        $minutes = $mine()->where('created_at', '>', now()->subDays(90))->whereNotNull('first_answer_at')->selectRaw('avg(extract(epoch from first_answer_at - created_at) / 60) as average')->value('average');

        return [
            'waiting' => $mine()->whereIn('status', TicketFlow::OPEN)->count(),
            'minutes' => $minutes === null ? null : (int) round((float) $minutes),
            'latest' => array_slice((new TicketDesk($this->side->ready()))->page(['tray' => 'ALL'])['data'], 0, 4),
        ];
    }

    private function raised(string $from, int $number): void
    {
        $ticket = DB::table('support_tickets')->where('id', $from)->first() ?? abort(404);
        $this->flow(false)->note($ticket, $this->person->id(), 'RAISED', null, TicketDesk::code($number));
    }

    private function say(string $id, string $body): void
    {
        DB::table('support_messages')->insert(['tenant_id' => $this->context->tenantId(), 'ticket_id' => $id, 'author_id' => $this->person->id(), 'body' => Secrets::hide($body)]);
    }

    /** @param 'NEW'|'REPLY' $why */
    private function tellDesk(string $id, string $why): void
    {
        $this->context->elevate(function () use ($id, $why): void {
            $ticket = DB::table('support_tickets')->where('id', $id)->first() ?? abort(404);
            $this->side->tell($ticket->assignee_id !== null ? [$ticket->assignee_id] : (new TicketDesk($this->side))->peopleOf($ticket->area_id), $why, $ticket);
        });
    }

    private function own(string $id, bool $lock = false): stdClass
    {
        return DB::table('support_tickets')->where('id', $id)->where('author_id', $this->person->id())->when($lock, fn ($q) => $q->lockForUpdate())->first() ?? abort(404);
    }

    private static function canWrite(stdClass $ticket): bool
    {
        return $ticket->merged_into === null && $ticket->status !== 'CLOSED' && ($ticket->status !== 'SOLVED' || Carbon::parse($ticket->solved_at)->gt(now()->subDays(TicketFlow::REOPEN_DAYS)));
    }

    private function flow(bool $platform): TicketFlow
    {
        return new TicketFlow($this->side->db(), $platform, $platform ? 'America/Lima' : $this->side->zone());
    }

    /** @return list<array{id: string, title: string}> */
    private function myCourses(): array
    {
        $courses = match ($this->person->role()) {
            'STUDENT' => $this->courses->attended($this->person->id()),
            'TEACHER', 'COORDINATOR' => array_column($this->dated->places(), 'title', 'id'),
            default => [],
        };

        return array_map(fn (string $id, string $title): array => ['id' => $id, 'title' => $title], array_keys($courses), array_values($courses));
    }

    /** @return list<array<string, mixed>> */
    private function messages(stdClass $ticket): array
    {
        $rows = DB::table('support_messages')->where('internal', false)
            ->whereIn('ticket_id', DB::table('support_tickets')->where('author_id', $this->person->id())->where(fn ($q) => $q->where('id', $ticket->id)->orWhere('merged_into', $ticket->id))->select('id'))->orderBy('created_at')->get();
        $names = $this->side->names('', array_values(array_unique(array_filter($rows->pluck('author_id')->all(), is_string(...)))));

        return array_values($rows->map(fn (stdClass $m): array => [
            'id' => $m->id, 'mine' => $m->author_id === $this->person->id(), 'author' => $m->author_id === null ? 'Equipo de NexoSkill' : ($names[$m->author_id] ?? ''), 'body' => $m->body, 'at' => $m->created_at,
        ])->all());
    }

    /** @return array<string, mixed> */
    private static function shown(stdClass $t): array
    {
        return ['id' => $t->id, 'code' => TicketDesk::code($t->number), 'subject' => $t->subject, 'topic' => $t->topic, 'status' => $t->status, 'unread' => $t->author_unread, 'at' => $t->last_at];
    }
}
