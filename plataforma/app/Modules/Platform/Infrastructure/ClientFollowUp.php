<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Shared\Desk\TicketDesk;
use App\Shared\Leads\LeadLetter;
use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Del prospecto al cliente que se queda: cómo está cada institución, qué se habló con ella y qué falta hacer. */
final readonly class ClientFollowUp
{
    private const string ZONE = 'America/Lima';

    /** Los primeros treinta días de un cliente nuevo: a cuántos días de empezar toca cada cosa. */
    private const array FIRST_STEPS = ['Llamada de bienvenida' => 1, 'Comprobar que subió a sus usuarios' => 4, 'Revisar juntos su primer curso' => 10, 'Confirmar que sus alumnos ya entran' => 20];

    /** Lo que resta la salud de un cliente, y cuánto pesa cada cosa. Con 3 está en riesgo. */
    private const array WEIGHT = ['LATE' => 3, 'SUSPENDED' => 3, 'LOW_USE' => 2, 'TRIAL_ENDS' => 2, 'QUIET' => 1, 'TICKETS' => 1];

    public function __construct(private ClientPlans $plans) {}

    /**
     * Todas las instituciones, con su salud. Las cuentas personales de docentes tienen su propia pantalla.
     *
     * @return list<array<string, mixed>>
     */
    public function all(?string $only = null): array
    {
        $rows = $this->db()->table('tenants as t')->where('t.kind', 'INSTITUTION')->when($only !== null, fn ($q) => $q->where('t.id', $only))
            ->leftJoin('tenant_settings as s', 's.tenant_id', '=', 't.id')->leftJoin('platform_clients as c', 'c.client_id', '=', 't.id')->leftJoin('platform_admins as a', 'a.id', '=', 'c.owner_id')
            ->get(['t.id', 't.created_at', 's.level', 'c.owner_id', 'a.full_name as owner', $this->db()->raw("coalesce(to_json(c.tags), '[]') as tags"),
                $this->db()->raw("(select count(distinct u.id) from users u join user_roles x on x.tenant_id = u.tenant_id and x.user_id = u.id join roles r on r.tenant_id = x.tenant_id and r.id = x.role_id where u.tenant_id = t.id and r.base_role = 'STUDENT' and u.status = 'ACTIVE' and u.last_seen_at > now() - interval '30 days') as seen"),
                $this->db()->raw('(select max(n.created_at) from platform_clients_notes n where n.client_id = t.id and n.kind <> \'SYSTEM\') as talked_at'),
                $this->db()->raw("(select count(*) from support_tickets k where k.tenant_id = t.id and k.scope = 'PLATFORM' and k.status not in ('SOLVED','CLOSED') and k.merged_into is null) as tickets")])->keyBy('id');
        $next = $this->db()->table('platform_clients_tasks')->whereNull('done_at')->selectRaw('distinct on (client_id) *')->orderBy('client_id')->orderBy('due_on')->orderByRaw('due_time nulls last')->get()->keyBy('client_id');

        $list = [];
        foreach ($this->plans->clients($only) as $client) {
            $row = $rows->get($client['id']);
            $task = $next->get($client['id']);
            if ($row !== null) {
                $client += ['created_at' => $row->created_at, 'level' => $row->level, 'owner_id' => $row->owner_id, 'owner' => $row->owner, 'tags' => json_decode($row->tags, true),
                    'seen' => (int) $row->seen, 'talked_at' => $row->talked_at, 'tickets' => (int) $row->tickets, 'next' => $task === null ? null : self::task($task)];
                $list[] = [...$client, ...$this->health($client)];
            }
        }

        return $list;
    }

    /**
     * Su ficha. Las consultas, solo para quien atiende Soporte y de las áreas que ve.
     *
     * @return array<string, mixed>
     */
    public function show(string $client, PlatformAdmin $me): array
    {
        $known = $this->all($client)[0] ?? abort(404);

        return [...$known,
            'url' => str_replace('{slug}', (string) $this->db()->table('tenants')->where('id', $client)->value('slug'), config()->string('tenancy.institution_url')),
            'people' => TeamStore::who('leads')->orderBy('a.full_name')->get(['a.id', 'a.full_name as name'])->all(),
            // Quien administra el aula ya dio su nombre y su correo a NexoSkill al recibirla
            'administrators' => $this->administrators($client),
            'contacts' => $this->db()->table('platform_clients_contacts')->where('client_id', $client)->orderBy('name')->get(['id', 'name', 'job', 'email', 'phone'])->all(),
            'tasks' => $this->db()->table('platform_clients_tasks')->where('client_id', $client)->where(fn ($q) => $q->whereNull('done_at')->orWhere('done_at', '>', now()->subDays(30)))
                ->orderByRaw('done_at is not null')->orderBy('due_on')->orderByRaw('due_time nulls last')->limit(100)->get()->map(self::task(...))->all(),
            'support' => $me->may('support') ? $this->tickets($client, $me) : null,
            'notes' => $this->db()->table('platform_clients_notes')->where('client_id', $client)->orderByDesc('created_at')->limit(200)->get(['id', 'kind', 'body', 'author', 'created_at as at'])->all(),
        ];
    }

    /**
     * Lo que falta hacer con cada cliente y con cada prospecto abierto, y lo hecho esta semana.
     *
     * @return list<array<string, mixed>>
     */
    public function tasks(): array
    {
        $recent = fn (Builder $q) => $q->whereNull('k.done_at')->orWhere('k.done_at', '>', now()->subDays(7));
        $clients = $this->db()->table('platform_clients_tasks as k')->join('tenants as t', 't.id', '=', 'k.client_id')->where($recent)
            ->selectRaw("k.id, k.title, k.due_on, k.due_time, k.done_at, 'CLIENT' as whose, t.id as of_id, t.name as of_name");
        $leads = $this->db()->table('platform_leads_tasks as k')->join('platform_leads as l', 'l.id', '=', 'k.lead_id')->join('platform_leads_stages as s', 's.id', '=', 'l.stage_id')->whereNotIn('s.kind', ['WON', 'LOST'])->where($recent)
            ->selectRaw("k.id, k.title, k.due_on, k.due_time, k.done_at, 'LEAD' as whose, l.id as of_id, coalesce(l.interest, l.name) as of_name");

        return array_values($this->db()->query()->fromSub($clients->unionAll($leads), 'k')->orderByRaw('k.done_at desc nulls first')->orderBy('k.due_on')->orderByRaw('k.due_time nulls last')->orderBy('k.id')->limit(500)->get()
            ->map(fn (stdClass $k): array => [...self::task($k), 'whose' => $k->whose, 'of' => ['id' => $k->of_id, 'name' => $k->of_name]])->all());
    }

    /** @param list<string> $tags */
    public function save(string $client, ?string $owner, array $tags): void
    {
        $this->exists($client);
        if ($owner !== null && ! TeamStore::who('leads')->where('a.id', $owner)->exists()) {
            throw ValidationException::withMessages(['owner_id' => 'Elige a alguien del equipo que vea el CRM.']);
        }
        $this->db()->table('platform_clients')->upsert([['client_id' => $client, 'owner_id' => $owner, 'tags' => $this->tags($tags)]], ['client_id'], ['owner_id', 'tags']);
    }

    public function note(string $client, string $kind, string $body, PlatformAdmin $by): void
    {
        $this->exists($client);
        $this->db()->table('platform_clients_notes')->insert(['client_id' => $client, 'kind' => $kind, 'body' => $body, 'author' => $by->full_name]);
    }

    /** @param array{title?: string, due_on?: string, due_time?: string|null, done?: bool} $data */
    public function putTask(string $client, ?string $task, array $data, PlatformAdmin $by): void
    {
        $this->exists($client);
        if ($task === null) {
            $this->db()->table('platform_clients_tasks')->insert(['client_id' => $client, ...$data]);

            return;
        }
        $this->db()->transaction(function () use ($client, $task, $data, $by): void {
            $was = $this->db()->table('platform_clients_tasks')->where('client_id', $client)->where('id', $task)->lockForUpdate()->first() ?? abort(404);
            $done = $data['done'] ?? null;
            unset($data['done']);
            if ($done !== null) {
                $data['done_at'] = $done ? ($was->done_at ?? now()) : null;
            }
            $this->db()->table('platform_clients_tasks')->where('id', $task)->update($data);
            if ($done === true && $was->done_at === null) {
                $this->note($client, 'SYSTEM', "Hecho: {$was->title}", $by);
            }
        });
    }

    public function drop(string $client, string $part, string $row): void
    {
        $this->db()->table("platform_clients_$part")->where('client_id', $client)->where('id', $row)->delete() === 1 || abort(404);
    }

    /** @param array{name: string, job: string|null, email: string|null, phone: string|null} $data */
    public function contact(string $client, ?string $contact, array $data): void
    {
        $this->exists($client);
        if ($contact === null) {
            $this->db()->table('platform_clients_contacts')->insert(['client_id' => $client, ...$data]);
        } else {
            $this->db()->table('platform_clients_contacts')->where('client_id', $client)->where('id', $contact)->update($data) === 1 || abort(404);
        }
    }

    /** Solo a quien ya es contacto o administra esa aula. La respuesta le llega a quien escribió. */
    public function mail(string $client, string $to, string $subject, string $body, PlatformAdmin $by): void
    {
        $this->exists($client);
        $known = [...array_column($this->administrators($client), 'email'), ...$this->db()->table('platform_clients_contacts')->where('client_id', $client)->whereNotNull('email')->pluck('email')->all()];
        if (! in_array(mb_strtolower($to), array_map(mb_strtolower(...), $known), true)) {
            throw ValidationException::withMessages(['to' => 'Elige a una de sus personas.']);
        }
        $this->db()->transaction(function () use ($client, $to, $subject, $body, $by): void {
            $this->note($client, 'EMAIL', mb_substr("Para {$to}. {$subject}\n\n{$body}", 0, 4000), $by);
            $letter = new LeadLetter($subject, $body, 'NexoSkill', $by->full_name, $by->email);
            $this->db()->afterCommit(fn () => Mail::to($to)->queue($letter));
        });
    }

    /** Lo que toca con quien acaba de llegar, para que nadie se quede solo el primer mes. */
    public static function welcome(string $client): void
    {
        $today = Carbon::now(self::ZONE);
        DB::connection('pgsql_platform')->table('platform_clients_tasks')->insert(array_map(fn (string $title, int $days): array => ['client_id' => $client, 'title' => $title, 'due_on' => $today->copy()->addDays($days)->toDateString()], array_keys(self::FIRST_STEPS), self::FIRST_STEPS));
    }

    /** Quien lo atendía y sus contactos pasan del prospecto a la ficha: nadie vuelve a preguntar lo mismo. */
    public static function fromLead(string $lead, string $client): void
    {
        $db = DB::connection('pgsql_platform');
        $was = $db->table('platform_leads')->where('id', $lead)->first(['owner_id', 'name', 'email', 'phone', 'interest']) ?? abort(404);
        $db->table('platform_clients')->insertOrIgnore(['client_id' => $client, 'owner_id' => $was->owner_id]);
        $db->table('platform_clients_contacts')->insertUsing(['client_id', 'name', 'job', 'email', 'phone'], $db->table('platform_leads_contacts')->where('lead_id', $lead)->where(fn (Builder $q) => $q->whereNotNull('email')->orWhereNotNull('phone'))->selectRaw('?::uuid, name, job, email, phone', [$client]));
        if ($was->email !== null || $was->phone !== null) {
            $db->table('platform_clients_contacts')->insert(['client_id' => $client, 'name' => $was->name, 'email' => $was->email, 'phone' => $was->phone]);
        }
    }

    /** Lo que le pasó al cliente, para que quede en su historial. */
    public static function log(string $client, string $what, ?string $adminId): void
    {
        $db = DB::connection('pgsql_platform');
        $db->table('platform_clients_notes')->insert(['client_id' => $client, 'kind' => 'SYSTEM', 'body' => mb_substr($what, 0, 4000), 'author' => $adminId === null ? 'NexoSkill' : (string) $db->table('platform_admins')->where('id', $adminId)->value('full_name')]);
    }

    /**
     * Razones a la vista, no un número misterioso.
     *
     * @param  array<string, mixed>  $c
     * @return array{health: string, reasons: list<string>}
     */
    private function health(array $c): array
    {
        $age = Carbon::parse($c['created_at'])->diffInDays(now());
        $plan = $c['plan'];
        $reasons = array_keys(array_filter([
            'LATE' => ! $c['suspended'] && $plan !== null && ! $plan['trial'] && in_array($plan['state'], ['LATE', 'READ_ONLY', 'ENDED'], true),
            'SUSPENDED' => $c['suspended'],
            'LOW_USE' => ! $c['suspended'] && $age > 14 && $c['students']['used'] > 0 && $c['students']['used'] > $c['seen'] * 2,
            'TRIAL_ENDS' => ! $c['suspended'] && $plan !== null && $plan['trial'] && $plan['ends_on'] < Carbon::now(self::ZONE)->addDays(7)->toDateString(),
            'QUIET' => Carbon::parse($c['talked_at'] ?? $c['created_at'])->diffInDays(now()) > 30,
            'TICKETS' => $c['tickets'] > 0,
        ]));
        $weight = array_sum(array_map(fn (string $r): int => self::WEIGHT[$r], $reasons));

        return ['health' => $weight >= 3 ? 'RISK' : ($weight > 0 ? 'WATCH' : 'GOOD'), 'reasons' => $reasons];
    }

    /** @return list<array{name: string, email: string}> */
    private function administrators(string $client): array
    {
        return array_values($this->db()->table('users as u')->join('user_roles as x', fn ($j) => $j->on('x.tenant_id', '=', 'u.tenant_id')->on('x.user_id', '=', 'u.id'))->join('roles as r', fn ($j) => $j->on('r.tenant_id', '=', 'x.tenant_id')->on('r.id', '=', 'x.role_id'))
            ->where('u.tenant_id', $client)->where('r.base_role', 'COORDINATOR')->where('r.restricted', false)->whereIn('u.status', ['ACTIVE', 'INVITED'])->whereNotNull('u.email')->distinct()->orderBy('u.first_name')->limit(20)->get(['u.first_name', 'u.last_name', 'u.email'])
            ->map(fn (stdClass $u): array => ['name' => "{$u->first_name} {$u->last_name}", 'email' => $u->email])->all());
    }

    /** @return list<array<string, mixed>> */
    private function tickets(string $client, PlatformAdmin $me): array
    {
        return array_values($this->db()->table('support_tickets as k')->where('k.tenant_id', $client)->where('k.scope', 'PLATFORM')->whereNull('k.merged_into')
            ->when(! $me->may('support.all'), fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereIn('k.platform_area_id', $this->db()->table('platform_support_area_people')->where('person_id', $me->id)->select('area_id'))->orWhere('k.platform_assignee_id', $me->id)))
            ->orderByDesc('k.last_at')->limit(50)->get(['k.id', 'k.number', 'k.subject', 'k.status', 'k.last_at'])->map(fn (stdClass $k): array => ['id' => $k->id, 'code' => TicketDesk::code($k->number), 'subject' => $k->subject, 'status' => $k->status, 'at' => $k->last_at])->all());
    }

    private function exists(string $client): void
    {
        $this->db()->table('tenants')->where('id', $client)->where('kind', 'INSTITUTION')->exists() || abort(404);
    }

    /** @param list<string> $tags */
    private function tags(array $tags): string
    {
        return '{'.implode(',', array_map(fn (string $t): string => '"'.addcslashes($t, '"\\').'"', array_values(array_unique($tags)))).'}';
    }

    /** @return array<string, mixed> */
    private static function task(stdClass $k): array
    {
        return ['id' => $k->id, 'title' => $k->title, 'on' => $k->due_on, 'time' => $k->due_time === null ? null : substr($k->due_time, 0, 5), 'done' => $k->done_at !== null];
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
