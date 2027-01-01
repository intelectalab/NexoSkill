<?php

declare(strict_types=1);

namespace App\Shared\Desk;

use App\Shared\Text\Marks;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Las bandejas y la atención de los tickets. Todo pasa por «seen»: nadie llega por aquí a uno que no le toca. */
final readonly class TicketDesk
{
    public const array TRAYS = ['UNASSIGNED', 'MINE', 'DUE', 'ALL', 'SOLVED'];

    private const array DONE = ['SOLVED', 'CLOSED'];

    private TicketFlow $flow;

    public function __construct(private DeskSide $side)
    {
        $this->flow = new TicketFlow($side->db(), $side->isPlatform(), $side->zone());
    }

    /**
     * @param  array{tray: string, area?: string|null, priority?: string|null, status?: string|null, client?: string|null, assignee?: string|null, from?: string|null, to?: string|null, tag?: string|null, q?: string|null}  $wanted
     * @return array{data: list<array<string, mixed>>, counts: array<string, int>, waiting: int, meta: array{total: int, page: int, pages: int}}
     */
    public function page(array $wanted): array
    {
        $area = $this->flow->column('area_id');
        $person = $this->flow->column('assignee_id');
        $day = fn (string $date): Carbon => Carbon::parse($date, $this->side->zone());
        $query = $this->tray($wanted['tray'])
            ->when($wanted['area'] ?? null, fn (Builder $q, string $x) => $q->where("t.$area", $x))
            ->when($wanted['priority'] ?? null, fn (Builder $q, string $x) => $q->where('t.priority', $x))
            ->when($wanted['status'] ?? null, fn (Builder $q, string $x) => $q->where('t.status', $x))
            ->when($wanted['client'] ?? null, fn (Builder $q, string $x) => $q->where('t.tenant_id', $x))
            ->when($wanted['assignee'] ?? null, fn (Builder $q, string $x) => $q->where("t.$person", $x))
            ->when($wanted['from'] ?? null, fn (Builder $q, string $x) => $q->where('t.created_at', '>=', $day($x)->startOfDay()->utc()))
            ->when($wanted['to'] ?? null, fn (Builder $q, string $x) => $q->where('t.created_at', '<=', $day($x)->endOfDay()->utc()))
            ->when($wanted['tag'] ?? null, fn (Builder $q, string $x) => $q->whereRaw('? = any (t.tags)', [$x]))
            ->when(trim($wanted['q'] ?? '') ?: null, fn (Builder $q, string $x) => $this->matching($q, $x));
        // Lo que vence antes va primero; lo resuelto, de lo último a lo primero
        $page = ($wanted['tray'] === 'SOLVED' ? $query->orderByDesc('t.last_at') : $query->orderByRaw('t.due_at nulls last')->orderBy('t.last_at'))->orderBy('t.id')->paginate(25);
        $counts = [];
        foreach (self::TRAYS as $tray) {
            $tray === 'SOLVED' || $counts[$tray] = $this->tray($tray)->count();
        }

        return ['data' => $this->shown(array_values($page->items())), 'counts' => $counts,
            'waiting' => $this->seen()->whereIn('t.status', TicketFlow::OPEN)->count(),
            'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()]];
    }

    /** @return array<string, mixed> el ticket con lo que se dijo, lo que cambió y los otros de la misma persona, por si están repetidos */
    public function open(string $id): array
    {
        $ticket = $this->find($id);
        $merged = $this->seen()->where('t.merged_into', $id)->pluck('t.id')->all();
        $messages = $this->side->db()->table('support_messages')->whereIn('ticket_id', [$id, ...$merged])->orderBy('created_at')->get();
        $events = $this->side->db()->table('support_ticket_events')->where('ticket_id', $id)->orderBy('created_at')->get();
        $staff = $this->side->staff();
        $names = $this->side->names($ticket->tenant_id, array_values(array_unique(array_filter([...$messages->pluck('author_id')->all(), ...$events->pluck('author_id')->all(), $ticket->author_id], is_string(...)))));
        $by = fn (stdClass $m): string => $m->platform_admin_id === null ? ($names[$m->author_id ?? ''] ?? '') : ($staff[$m->platform_admin_id] ?? 'Equipo de NexoSkill');
        $others = $this->seen()->where('t.author_id', $ticket->author_id)->where('t.id', '<>', $id)->whereNull('t.merged_into')->whereNotIn('t.status', self::DONE)->orderByDesc('t.last_at')->limit(20)->get(['t.id', 't.number', 't.subject']);
        $into = $ticket->merged_into === null ? null : $this->side->db()->table('support_tickets')->where('id', $ticket->merged_into)->first(['id', 'number', 'subject']);
        $brief = fn (stdClass $t): array => ['id' => $t->id, 'code' => self::code($t->number), 'subject' => $t->subject];

        return [...$this->shown([$ticket])[0], 'author' => $names[$ticket->author_id] ?? '', 'browser' => $ticket->browser, 'page' => $ticket->page, 'impact' => $ticket->impact,
            'rating' => $ticket->rating, 'rating_note' => $ticket->rating_note, 'course' => $ticket->course_title, 'merged_into' => $into === null ? null : $brief($into),
            'others' => array_values($others->map($brief)->all()),
            'messages' => array_values($messages->map(fn (stdClass $m): array => ['id' => $m->id, 'mine' => ($this->side->isPlatform() ? $m->platform_admin_id : $m->author_id) === $this->side->me(),
                'staff' => $m->platform_admin_id !== null || $m->author_id !== $ticket->author_id, 'internal' => $m->internal, 'author' => $by($m), 'body' => $m->body, 'at' => $m->created_at])->all()),
            'events' => array_values($events->map(fn (stdClass $e): array => ['id' => $e->id, 'who' => $by($e), 'what' => $e->what, 'before' => $e->before, 'after' => $e->after, 'at' => $e->created_at])->all())];
    }

    /** @param list<string> $tell a quién se menciona en una nota interna */
    public function say(string $id, string $body, bool $internal, bool $solve, array $tell = []): stdClass
    {
        self::checkAttachments($body);
        if (array_diff($tell, array_keys($this->side->staff())) !== []) {
            throw ValidationException::withMessages(['tell' => 'Esa persona ya no atiende.']);
        }

        return $this->side->db()->transaction(function () use ($id, $body, $internal, $solve, $tell): stdClass {
            $ticket = $this->find($id, lock: true);
            $ticket->merged_into === null || abort(409, 'Esta consulta se unió a otra: responde en esa.');
            $this->write($ticket, $body, $internal);
            if ($internal) {
                $to = array_values(array_diff($tell, [$this->side->me()]));
                $to === [] || $this->side->tell($to, 'MENTION', $ticket);

                return $ticket;
            }
            $next = $solve ? 'SOLVED' : 'WAITING';
            $this->put($ticket, [...$this->moved($ticket, $next), 'last_at' => now(), 'author_unread' => true, 'first_answer_at' => $ticket->first_answer_at ?? now(),
                // Quien responde primero se queda con él
                $this->flow->column('assignee_id') => $ticket->{$this->flow->column('assignee_id')} ?? $this->side->me()]);
            $ticket->status === $next || $this->flow->note($ticket, $this->side->me(), 'STATUS', $ticket->status, $next);
            $this->side->answered($ticket, $solve);

            return $ticket;
        });
    }

    /** @param array{area_id?: string, priority?: string, status?: string, assignee_id?: string|null, tags?: list<string>, course_id?: string|null, course_title?: string|null, note?: string|null} $wanted */
    public function change(string $id, array $wanted): stdClass
    {
        return $this->side->db()->transaction(function () use ($id, $wanted): stdClass {
            $ticket = $this->find($id, lock: true);
            [$areaKey, $personKey] = [$this->flow->column('area_id'), $this->flow->column('assignee_id')];
            $values = [];
            $now = $this->flow->area($ticket->$areaKey);
            $area = $now;
            if (isset($wanted['area_id']) && $wanted['area_id'] !== $ticket->$areaKey) {
                $area = $this->flow->area($wanted['area_id']) ?? throw ValidationException::withMessages(['area_id' => 'Elige un área.']);
                $values += [$areaKey => $area->id, $personKey => $this->flow->receiver($area->id)];
                $this->flow->note($ticket, $this->side->me(), 'AREA', $now?->name, $area->name);
            }
            $priority = $wanted['priority'] ?? $ticket->priority;
            if ($priority !== $ticket->priority) {
                $values['priority'] = $priority;
                $this->flow->note($ticket, $this->side->me(), 'PRIORITY', $ticket->priority, $priority);
            }
            if ($area !== $now || $priority !== $ticket->priority) {
                $values = [...$values, ...$this->recounted($ticket, $now, $area, $priority)];
            }
            if (isset($wanted['status']) && $wanted['status'] !== $ticket->status) {
                $values = [...$values, ...$this->moved($ticket, $wanted['status'])];
                $this->flow->note($ticket, $this->side->me(), 'STATUS', $ticket->status, $wanted['status']);
            }
            if (array_key_exists('assignee_id', $wanted) && $wanted['assignee_id'] !== $ticket->$personKey) {
                $staff = $this->side->staff();
                $who = $wanted['assignee_id'];
                $who === null || isset($staff[$who]) || throw ValidationException::withMessages(['assignee_id' => 'Esa persona ya no atiende.']);
                $values[$personKey] = $who;
                $this->flow->note($ticket, $this->side->me(), 'PERSON', $staff[$ticket->$personKey ?? ''] ?? null, $staff[$who ?? ''] ?? null);
            }
            if (isset($wanted['tags'])) {
                $tags = TicketFlow::toArray($wanted['tags']);
                $values['tags'] = $tags;
                $tags === TicketFlow::toArray(TicketFlow::words($ticket->tags)) || $this->flow->note($ticket, $this->side->me(), 'TAGS', null, implode(', ', $wanted['tags']));
            }
            if (array_key_exists('course_id', $wanted)) {
                $values += ['course_id' => $wanted['course_id'], 'course_title' => $wanted['course_title'] ?? null];
                $this->flow->note($ticket, $this->side->me(), 'COURSE', $ticket->course_title, $wanted['course_title'] ?? null);
            }
            trim($wanted['note'] ?? '') === '' || $this->write($ticket, trim($wanted['note']), internal: true);
            $values === [] || $this->put($ticket, $values);
            $new = $values[$personKey] ?? null;
            if (is_string($new) && $new !== $this->side->me()) {
                $this->side->tell([$new], 'ASSIGNED', $ticket);
            } elseif ($area !== $now && $new === null && $area !== null && ($people = $this->peopleOf($area->id)) !== []) {
                $this->side->tell($people, 'NEW', $ticket);
            }
            if (($wanted['status'] ?? null) === 'SOLVED' && $ticket->status !== 'SOLVED') {
                $this->put($ticket, ['author_unread' => true]);
                $this->side->answered($ticket, true);
            }

            return $ticket;
        });
    }

    /** Dos veces lo mismo, de la misma persona: se sigue en uno, con lo que se dijo en los dos. */
    public function merge(string $id, string $into): void
    {
        $this->side->db()->transaction(function () use ($id, $into): void {
            $ticket = $this->find($id, lock: true);
            $target = $this->find($into, lock: true);
            if ($id === $into || $ticket->author_id !== $target->author_id || $ticket->tenant_id !== $target->tenant_id || $target->merged_into !== null || $ticket->merged_into !== null) {
                throw ValidationException::withMessages(['into' => 'Solo se unen dos consultas de la misma persona.']);
            }
            // Lo que ya se había unido a este pasa también
            $this->side->db()->table('support_tickets')->where('merged_into', $id)->update(['merged_into' => $into]);
            $this->put($ticket, [...$this->flow->stopped(null), 'status' => 'CLOSED', 'solved_at' => now(), 'merged_into' => $into]);
            $this->flow->note($ticket, $this->side->me(), 'MERGED', null, self::code($target->number));
            $this->flow->note($target, $this->side->me(), 'MERGED', self::code($ticket->number), null);
        });
    }

    /** Anota uno que llegó por teléfono o en persona, a nombre de quien preguntó. */
    public function take(string $tenantId, string $authorId, string $subject, string $areaId, string $impact, string $body): string
    {
        self::checkAttachments($body);

        return $this->side->db()->transaction(function () use ($tenantId, $authorId, $subject, $areaId, $impact, $body): string {
            $area = $this->flow->area($areaId) ?? throw ValidationException::withMessages(['area_id' => 'Elige un área.']);
            $id = (string) Str::uuid();
            $this->side->db()->table('support_tickets')->insert(['id' => $id, 'tenant_id' => $tenantId, 'scope' => $this->side->isPlatform() ? 'PLATFORM' : 'INSTITUTION', 'author_id' => $authorId, 'created_at' => now(), 'last_at' => now(),
                'number' => self::number($this->side), 'subject' => $subject, 'topic' => 'OTHER', 'impact' => $impact, 'priority' => $priority = TicketFlow::IMPACTS[$impact],
                $this->flow->column('area_id') => $areaId, $this->flow->column('assignee_id') => $this->side->me()]);
            $ticket = $this->side->db()->table('support_tickets')->where('id', $id)->first() ?? abort(404);
            $this->put($ticket, $this->flow->running($area, $priority));
            $this->write($ticket, $body, internal: false);
            $this->flow->note($ticket, $this->side->me(), 'CREATED');

            return $id;
        });
    }

    /** @return array<string, mixed> los tiempos y la calificación de los tickets de esas fechas */
    public function report(string $from, string $to): array
    {
        $zone = $this->side->zone();
        $area = $this->flow->column('area_id');
        $rows = fn (): Builder => $this->seen()->whereNull('t.merged_into')->whereBetween('t.created_at', [Carbon::parse($from, $zone)->startOfDay()->utc(), Carbon::parse($to, $zone)->endOfDay()->utc()]);
        $sums = "count(*) as total, count(*) filter (where t.status in ('SOLVED','CLOSED')) as solved, count(*) filter (where t.late or t.due_at < now()) as late,
            avg(extract(epoch from t.first_answer_at - t.created_at) / 60) as first, avg(extract(epoch from t.solved_at - t.created_at) / 60) as solution, avg(t.rating) as rating, count(t.rating) as rated";
        $read = fn (?stdClass $r): array => ['total' => (int) ($r->total ?? 0), 'solved' => (int) ($r->solved ?? 0), 'late' => (int) ($r->late ?? 0), 'first' => self::whole($r->first ?? null), 'solution' => self::whole($r->solution ?? null),
            'rating' => isset($r->rating) ? round((float) $r->rating, 1) : null, 'rated' => (int) ($r->rated ?? 0)];
        $names = $this->areaNames();

        return [...$read($rows()->selectRaw($sums)->first()),
            'areas' => array_values($rows()->selectRaw("t.$area as area, $sums")->groupBy("t.$area")->orderByDesc('total')->get()->map(fn (stdClass $r): array => ['name' => $names[$r->area ?? ''] ?? null, ...$read($r)])->all()),
            'topics' => array_values($rows()->selectRaw('t.topic, count(*) as total')->groupBy('t.topic')->orderByDesc('total')->get()->map(fn (stdClass $r): array => ['topic' => $r->topic, 'total' => (int) $r->total])->all()),
            'tags' => array_values($rows()->crossJoin($this->side->db()->raw('lateral unnest(t.tags) as g(tag)'))->selectRaw('g.tag, count(*) as total')->groupBy('g.tag')->orderByDesc('total')->orderBy('g.tag')->limit(10)->get()->map(fn (stdClass $r): array => ['tag' => $r->tag, 'total' => (int) $r->total])->all())];
    }

    /** Cada pocos minutos: avisa lo que está por vencer y lo vencido, y cierra lo que quedó resuelto. */
    public function watch(): void
    {
        $table = fn (): Builder => $this->side->db()->table('support_tickets as t')->where('t.scope', $this->side->isPlatform() ? 'PLATFORM' : 'INSTITUTION');
        $table()->where('t.status', 'SOLVED')->where('t.solved_at', '<', now()->subDays(TicketFlow::REOPEN_DAYS))->update(['status' => 'CLOSED']);
        $person = $this->flow->column('assignee_id');
        $area = $this->flow->column('area_id');
        $steps = [3 => ['VERY_LATE', $table()->where('t.told', 2)->where('t.due_at', '<', now()->subHours(4))], 2 => ['LATE', $table()->where('t.told', '<', 2)->where('t.due_at', '<=', now())], 1 => ['WARN', $table()->where('t.told', 0)->where('t.warn_at', '<=', now())->where('t.due_at', '>', now())]];
        foreach ($steps as $step => [$why, $query]) {
            foreach ($query->limit(200)->get() as $ticket) {
                $this->put($ticket, ['told' => $step, ...($step > 1 ? ['late' => true] : [])]);
                $lead = $step === 2 ? $this->leadOf($ticket->$area) : null;
                $to = match ($step) {
                    1 => array_filter([$ticket->$person]) ?: $this->peopleOf($ticket->$area),
                    2 => array_unique(array_filter([$ticket->$person, $lead])) ?: $this->peopleOf($ticket->$area),
                    default => [],
                };
                $this->side->tell(array_values($to), $why, $ticket);
            }
        }
    }

    /** @return list<string> quienes atienden un área; vacía si no hay nadie asignado */
    public function peopleOf(?string $area): array
    {
        return array_values(array_map(strval(...), $this->side->db()->table($this->flow->prefix().'support_area_people')->where('area_id', $area)
            ->where(fn (Builder $q) => $q->whereNull('away_until')->orWhere('away_until', '<', Carbon::now($this->side->zone())->toDateString()))->pluck('person_id')->all()));
    }

    public function find(string $id, bool $lock = false): stdClass
    {
        return $this->seen()->where('t.id', $id)->when($lock, fn (Builder $q) => $q->lockForUpdate())->first(['t.*']) ?? abort(404);
    }

    /** El siguiente número: uno corrido para NexoSkill y otro para cada institución. */
    public static function number(DeskSide $side): int
    {
        if ($side->isPlatform()) {
            return (int) $side->db()->scalar("select nextval('platform_ticket_number')");
        }
        $side->db()->select("select pg_advisory_xact_lock(hashtext('ticket:' || app.tenant_id()::text))");

        return (int) $side->db()->table('support_tickets')->where('scope', 'INSTITUTION')->max('number') + 1;
    }

    public static function code(int $number): string
    {
        return 'TK-'.str_pad((string) $number, 4, '0', STR_PAD_LEFT);
    }

    public static function checkAttachments(string $body): void
    {
        if (Marks::attachments($body) > 10) {
            throw ValidationException::withMessages(['body' => 'Un mensaje lleva hasta 10 archivos.']);
        }
    }

    private function leadOf(?string $area): ?string
    {
        $lead = $this->side->db()->table($this->flow->prefix().'support_area_people')->where('area_id', $area)->where('leads', true)->value('person_id');

        return is_string($lead) ? $lead : null;
    }

    /** Lo que ve quien atiende: todo, o lo de sus áreas y lo que le asignaron. */
    private function seen(): Builder
    {
        $areas = $this->side->areas();

        return $this->side->db()->table('support_tickets as t')->where('t.scope', $this->side->isPlatform() ? 'PLATFORM' : 'INSTITUTION')
            ->when($areas !== null, fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereIn('t.'.$this->flow->column('area_id'), $areas ?? [])->orWhere('t.'.$this->flow->column('assignee_id'), $this->side->me())));
    }

    private function tray(string $tray): Builder
    {
        $person = 't.'.$this->flow->column('assignee_id');
        $query = $this->seen()->whereNull('t.merged_into')->select('t.*');

        return match ($tray) {
            'SOLVED' => $query->whereIn('t.status', self::DONE),
            'UNASSIGNED' => $query->whereNotIn('t.status', self::DONE)->whereNull($person),
            'MINE' => $query->whereNotIn('t.status', self::DONE)->where($person, $this->side->me()),
            'DUE' => $query->whereNotIn('t.status', self::DONE)->where('t.due_at', '<', now()->addHours(4)),
            default => $query->whereNotIn('t.status', self::DONE),
        };
    }

    private function matching(Builder $query, string $text): Builder
    {
        $like = '%'.addcslashes(trim($text), '%_\\').'%';
        $number = preg_match('/^(?:tk-?)?0*(\d{1,8})$/i', trim($text), $found) === 1 ? (int) $found[1] : null;

        return $query->where(fn (Builder $q) => $q->where('t.subject', 'ilike', $like)->orWhere(fn (Builder $w) => $this->side->named($w, trim($text)))
            ->orWhereExists(fn (Builder $m) => $m->selectRaw('1')->from('support_messages as m')->whereColumn('m.ticket_id', 't.id')->where('m.body', 'ilike', $like))
            ->when($number !== null, fn (Builder $w) => $w->orWhere('t.number', $number)));
    }

    /** @return array<string, mixed> lo que cambia en el reloj al pasar a ese estado */
    private function moved(stdClass $ticket, string $status): array
    {
        $area = $this->flow->area($ticket->{$this->flow->column('area_id')});
        if (in_array($status, TicketFlow::OPEN, true)) {
            $clock = match (true) {
                $ticket->due_at !== null => [],
                in_array($ticket->status, self::DONE, true) => $this->flow->running($area, $ticket->priority),
                default => $this->flow->running($area, $ticket->priority, $ticket->minutes_left),
            };

            return [...$clock, 'status' => $status, 'solved_at' => null];
        }
        $done = in_array($status, self::DONE, true);

        return [...$this->flow->stopped($done ? null : $this->flow->left($ticket, $area)), 'status' => $status, 'solved_at' => $done ? ($ticket->solved_at ?? now()) : null,
            'late' => $ticket->late || ($ticket->due_at !== null && Carbon::parse($ticket->due_at)->isPast())];
    }

    /**
     * Con otra prioridad o en otra área, lo que ya se esperó se descuenta.
     *
     * @return array<string, mixed>
     */
    private function recounted(stdClass $ticket, ?stdClass $from, ?stdClass $to, string $priority): array
    {
        $left = $this->flow->left($ticket, $from);
        if ($left === null && $from !== null) {
            return [];
        }
        $spent = $from === null ? 0 : max(0, (TicketFlow::hours($from, $ticket->priority) ?? 0) * 60 - $left);
        $rest = max(0, (TicketFlow::hours($to, $priority) ?? 0) * 60 - $spent);

        return $ticket->due_at === null && ! in_array($ticket->status, TicketFlow::OPEN, true) ? $this->flow->stopped($rest) : $this->flow->running($to, $priority, $rest);
    }

    /** @param array<string, mixed> $values */
    private function put(stdClass $ticket, array $values): void
    {
        $this->side->db()->table('support_tickets')->where('id', $ticket->id)->update($values);
    }

    private function write(stdClass $ticket, string $body, bool $internal): void
    {
        $this->side->db()->table('support_messages')->insert(['tenant_id' => $ticket->tenant_id, 'ticket_id' => $ticket->id, $this->side->isPlatform() ? 'platform_admin_id' : 'author_id' => $this->side->me(), 'body' => Secrets::hide($body), 'internal' => $internal]);
    }

    /** @return array<string, string> */
    private function areaNames(): array
    {
        /** @var array<string, string> */
        return $this->side->db()->table($this->flow->prefix().'support_areas')->pluck('name', 'id')->all();
    }

    /**
     * @param  list<stdClass>  $tickets
     * @return list<array<string, mixed>>
     */
    private function shown(array $tickets): array
    {
        $areas = $this->areaNames();
        $staff = $this->side->staff();
        $clients = $this->side->isPlatform() ? $this->side->db()->table('tenants')->whereIn('id', array_column($tickets, 'tenant_id'))->pluck('name', 'id')->all() : [];
        $names = $clients !== [] || $tickets === [] ? [] : $this->side->names($tickets[0]->tenant_id, array_values(array_unique(array_column($tickets, 'author_id'))));

        return array_map(function (stdClass $t) use ($areas, $staff, $clients, $names): array {
            $person = $t->{$this->flow->column('assignee_id')};
            $area = $t->{$this->flow->column('area_id')};

            return ['id' => $t->id, 'code' => self::code($t->number), 'subject' => $t->subject, 'who' => $clients[$t->tenant_id] ?? $names[$t->author_id] ?? '', 'topic' => $t->topic, 'priority' => $t->priority, 'status' => $t->status, 'unread' => false,
                'area_id' => $area, 'area' => $areas[$area ?? ''] ?? null, 'assignee_id' => $person, 'assignee' => $staff[$person ?? ''] ?? null, 'due_at' => $t->due_at, 'tags' => TicketFlow::words($t->tags), 'created_at' => $t->created_at, 'at' => $t->last_at];
        }, $tickets);
    }

    private static function whole(mixed $number): ?int
    {
        return is_numeric($number) ? (int) round((float) $number) : null;
    }
}
