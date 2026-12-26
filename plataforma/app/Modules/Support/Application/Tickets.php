<?php

declare(strict_types=1);

namespace App\Modules\Support\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Support\Domain\Events\QuestionAnswered;
use App\Modules\Support\Domain\Events\QuestionAsked;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Las consultas. Alumnos, docentes y familias le preguntan a la administración de su institución; la administración, al
 * equipo de NexoSkill. Quien pregunta ve las suyas, y la administración, las que le hacen a ella.
 */
final readonly class Tickets
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private StudentDirectory $people, private AuditTrail $audit) {}

    /** @return list<array<string, mixed>> */
    public function mine(): array
    {
        return array_values(DB::table('support_tickets')->where('author_id', $this->person->id())->orderByDesc('last_at')->limit(100)->get()->map(self::shown(...))->all());
    }

    public function ask(string $subject, string $topic, string $body): string
    {
        $id = (string) Str::uuid();
        $toTeam = $this->person->isAdministrator();
        DB::transaction(function () use ($id, $subject, $topic, $body, $toTeam): void {
            DB::table('support_tickets')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'scope' => $toTeam ? 'PLATFORM' : 'INSTITUTION', 'author_id' => $this->person->id(), 'subject' => $subject, 'topic' => $topic]);
            $this->say($id, $body);
            $toTeam || $this->tellDesk($id, $subject);
        });

        return $id;
    }

    /** Lo que agrega quien preguntó. Si ya estaba cerrada, se abre otra vez. */
    public function add(string $id, string $body): void
    {
        DB::transaction(function () use ($id, $body): void {
            $ticket = $this->own($id, lock: true);
            $this->say($id, $body);
            DB::table('support_tickets')->where('id', $id)->update(['status' => 'OPEN', 'last_at' => now(), 'author_unread' => false]);
            $ticket->status !== 'OPEN' && $ticket->scope === 'INSTITUTION' && $this->tellDesk($id, $ticket->subject);
        });
    }

    public function solved(string $id): void
    {
        $this->own($id);
        DB::table('support_tickets')->where('id', $id)->update(['status' => 'CLOSED', 'author_unread' => false]);
    }

    /** @return array<string, mixed> */
    public function openMine(string $id): array
    {
        $ticket = $this->own($id);
        $ticket->author_unread && DB::table('support_tickets')->where('id', $id)->update(['author_unread' => false]);

        return [...self::shown($ticket), 'messages' => $this->messages($ticket)];
    }

    /** @return array{data: list<array<string, mixed>>, waiting: int, meta: array{total: int, page: int, pages: int}} */
    public function desk(string $status): array
    {
        $page = DB::table('support_tickets')->where('scope', 'INSTITUTION')->where('status', $status)
            ->when($status === 'OPEN', fn ($q) => $q->orderByRaw("array_position(array['HIGH','MEDIUM','LOW'], priority::text)"))
            // Lo que espera, de lo más antiguo a lo más nuevo; lo demás, al revés
            ->orderBy('last_at', $status === 'OPEN' ? 'asc' : 'desc')->orderBy('id')->paginate(25);
        $names = $this->names(array_column($page->items(), 'author_id'));

        return [
            'data' => array_values(array_map(fn (stdClass $t): array => [...self::shown($t), 'who' => $names[$t->author_id] ?? ''], $page->items())),
            'waiting' => DB::table('support_tickets')->where('scope', 'INSTITUTION')->where('status', 'OPEN')->count(),
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()],
        ];
    }

    /**
     * Para el panel: las últimas consultas y cuánto se tarda en dar la primera respuesta, en los últimos 90 días.
     *
     * @return array{waiting: int, minutes: int|null, latest: list<array<string, mixed>>}
     */
    public function recent(): array
    {
        $minutes = DB::selectOne("select avg(extract(epoch from r.first - t.created_at) / 60) as average from support_tickets t
            join lateral (select min(m.created_at) as first from support_messages m where m.ticket_id = t.id and m.author_id is distinct from t.author_id) r on r.first is not null
            where t.scope = 'INSTITUTION' and t.created_at > ?", [now()->subDays(90)])?->average;
        $latest = DB::table('support_tickets')->where('scope', 'INSTITUTION')->orderByDesc('last_at')->orderBy('id')->limit(4)->get();
        $names = $this->names(array_values($latest->pluck('author_id')->map(strval(...))->all()));

        return [
            'waiting' => DB::table('support_tickets')->where('scope', 'INSTITUTION')->where('status', 'OPEN')->count(),
            'minutes' => $minutes === null ? null : (int) round((float) $minutes),
            'latest' => array_values($latest->map(fn (stdClass $t): array => [...self::shown($t), 'who' => $names[$t->author_id] ?? ''])->all()),
        ];
    }

    /** @return array<string, mixed> */
    public function openAtDesk(string $id): array
    {
        $ticket = $this->atDesk($id);

        return [...self::shown($ticket), 'who' => $this->names([$ticket->author_id])[$ticket->author_id] ?? '', 'messages' => $this->messages($ticket)];
    }

    public function answer(string $id, string $body): void
    {
        DB::transaction(function () use ($id, $body): void {
            $ticket = $this->atDesk($id, lock: true);
            $this->say($id, $body);
            DB::table('support_tickets')->where('id', $id)->update(['status' => 'ANSWERED', 'last_at' => now(), 'author_unread' => true]);
            DB::afterCommit(fn () => event(new QuestionAnswered($id, $ticket->author_id, $ticket->subject)));
        });
    }

    public function prioritize(string $id, string $priority): void
    {
        $this->atDesk($id);
        DB::table('support_tickets')->where('id', $id)->update(['priority' => $priority]);
    }

    public function close(string $id): void
    {
        $ticket = $this->atDesk($id);
        if ($ticket->status !== 'CLOSED') {
            DB::table('support_tickets')->where('id', $id)->update(['status' => 'CLOSED']);
            $this->audit->note('support.closed', 'support', $id, ['name' => $ticket->subject]);
        }
    }

    private function say(string $id, string $body): void
    {
        DB::table('support_messages')->insert(['tenant_id' => $this->context->tenantId(), 'ticket_id' => $id, 'author_id' => $this->person->id(), 'body' => $body]);
    }

    private function tellDesk(string $id, string $subject): void
    {
        $from = $this->names([$this->person->id()])[$this->person->id()] ?? '';
        DB::afterCommit(fn () => event(new QuestionAsked($id, $subject, $from)));
    }

    private function own(string $id, bool $lock = false): stdClass
    {
        return DB::table('support_tickets')->where('id', $id)->where('author_id', $this->person->id())->when($lock, fn ($q) => $q->lockForUpdate())->first() ?? abort(404);
    }

    private function atDesk(string $id, bool $lock = false): stdClass
    {
        return DB::table('support_tickets')->where('id', $id)->where('scope', 'INSTITUTION')->when($lock, fn ($q) => $q->lockForUpdate())->first() ?? abort(404);
    }

    /** @return list<array<string, mixed>> quien no es del personal no lee la tabla de personas: aquí solo llegan las de su consulta */
    private function messages(stdClass $ticket): array
    {
        $rows = DB::table('support_messages')->where('ticket_id', $ticket->id)->orderBy('created_at')->get();
        $names = $this->names(array_values(array_filter($rows->pluck('author_id')->all(), is_string(...))));

        return array_values($rows->map(fn (stdClass $m): array => [
            'id' => $m->id, 'mine' => $m->author_id === $this->person->id(), 'author' => $m->author_id === null ? 'Equipo de NexoSkill' : ($names[$m->author_id] ?? ''), 'body' => $m->body, 'at' => $m->created_at,
        ])->all());
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, string>
     */
    private function names(array $ids): array
    {
        return $this->context->elevate(fn (): array => array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $this->people->describe(array_values(array_unique($ids)))));
    }

    /** @return array<string, mixed> */
    private static function shown(stdClass $t): array
    {
        return ['id' => $t->id, 'subject' => $t->subject, 'topic' => $t->topic, 'priority' => $t->priority, 'status' => $t->status, 'unread' => $t->author_unread, 'at' => $t->last_at];
    }
}
