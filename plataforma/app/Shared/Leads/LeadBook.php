<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use App\Shared\Desk\TicketFlow;
use App\Shared\Money\Country;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use stdClass;

/** Las personas interesadas, en cada una de sus vistas: tablero, lista, calendario, pronóstico y ficha. */
final readonly class LeadBook
{
    public const array SOURCES = ['WEB' => 'Web', 'WHATSAPP' => 'WhatsApp', 'PHONE' => 'Teléfono', 'BLOG' => 'Blog', 'REFERRAL' => 'Recomendación', 'TEACHER' => 'Docente', 'EVENT' => 'Evento', 'IMPORT' => 'Excel', 'MANUAL' => 'Otro'];

    public const array KINDS = ['company' => 'Empresa', 'higher' => 'Universidad o instituto', 'academy' => 'Academia', 'center' => 'Centro de capacitación', 'school' => 'Colegio', 'kinder' => 'Jardín o nido'];

    /** Llegaron hace poco, nadie les habla hace una semana, lo que sigue está atrasado o no hay nada previsto. */
    public const array WHEN = ['NEW7', 'NEW30', 'QUIET7', 'TODAY', 'LATE', 'NONE'];

    /** Por qué columna se puede ordenar la lista, siempre sobre todos los que cumplen el filtro. */
    private const array SORTS = ['name' => 'lower(l.name)', 'size' => 'l.size', 'amount' => 'l.amount', 'stage' => 's.position', 'next' => 'n.due_on', 'source' => 'l.source', 'close' => 'l.close_on', 'last' => 'c.last_at'];

    /** Los que entran en un Excel. */
    public const int SHEET = 10000;

    private const int PER_COLUMN = 50;

    public LeadStages $stages;

    public function __construct(public LeadSide $side)
    {
        $this->stages = new LeadStages($side);
    }

    /** @return array<string, mixed> lo que hace falta para filtrar y para llenar una ficha */
    public function setup(): array
    {
        $staff = $this->side->staff();

        return [
            'me' => $this->side->me()['id'],
            'stages' => array_values($this->stages->all()),
            'people' => array_map(fn (string $id, string $name): array => ['id' => $id, 'name' => $name], array_keys($staff), $staff),
            'plans' => $this->query()->whereNotNull('l.plan')->distinct()->orderBy('l.plan')->limit(50)->pluck('l.plan')->all(),
            // Lo que se ofrece va por su curso o paquete; lo que piden y no hay, aparte
            'interests' => $this->side->own() === null ? [] : $this->query()->whereNotNull('l.interest')->whereRaw('num_nonnulls(l.course_id, l.bundle_id) = 1')->distinct()->orderBy('l.interest')->limit(300)->pluck('l.interest')->all(),
            'others' => $this->side->own() === null ? [] : $this->wished()->limit(100)->pluck('interest')->all(),
            'products' => $this->side->products(),
            'fields' => $this->side->own()?->all('LEAD') ?? [],
            'areas' => $this->side->own() === null ? [] : $this->side->db()->table('course_categories as k')->leftJoin('course_categories as m', 'm.id', '=', 'k.parent_id')
                ->orderByRaw('coalesce(m.position, k.position), coalesce(m.name, k.name), k.parent_id is not null, k.position, k.name')->selectRaw("k.id, concat_ws(' › ', m.name, k.name) as name")->get()->all(),
            'campaigns' => $this->query()->whereNotNull('l.utm_campaign')->groupByRaw('lower(l.utm_campaign)')->orderByRaw('max(l.created_at) desc')->limit(100)->selectRaw('min(l.utm_campaign) AS campaign')->pluck('campaign')->all(),
            'country' => $this->side->country(),
            'countries' => $this->countries(),
            // Sin su país no se les puede escribir por WhatsApp
            'unsure_phones' => $this->unsure()->count(),
            'tags' => $this->query()->selectRaw('DISTINCT unnest(l.tags) AS tag')->orderBy('tag')->limit(200)->pluck('tag')->all(),
            'views' => $this->views(),
            'summary' => $this->summary(),
        ];
    }

    /** @return array{data: list<array<string, mixed>>, meta: array{total: int, page: int, pages: int}} */
    public function page(Request $request): array
    {
        $request->validate(['page' => ['nullable', 'integer', 'between:1,100000'], 'sort' => ['nullable', Rule::in(array_keys(self::SORTS))], 'down' => ['nullable', 'boolean']]);
        $by = self::SORTS[$request->string('sort')->value()] ?? null;
        // Si no se elige una columna: primero, a quien hay que escribir antes
        $page = $this->filtered($request)->when($by !== null, fn (Builder $q) => $q->orderByRaw($by.($request->boolean('down') ? ' desc' : ' asc').' nulls last'))->orderByRaw('n.due_on NULLS LAST, n.due_time NULLS LAST')->orderByDesc('l.created_at')->orderBy('l.id')->paginate(25);

        return ['data' => $this->shown(new Collection($page->items())), 'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()]];
    }

    /** @return list<array<string, mixed>> todos los que cumplen el filtro, para descargarlos */
    public function everyone(Request $request): array
    {
        $request->validate(['ids' => ['nullable', 'array', 'max:200'], 'ids.*' => ['uuid']]);
        /** @var list<string> $ids */
        $ids = $request->array('ids');

        return $this->shown($this->filtered($request)->when($ids !== [], fn (Builder $q) => $q->whereIn('l.id', $ids))->orderByDesc('l.created_at')->orderBy('l.id')->limit(self::SHEET)->get());
    }

    public function count(Request $request): int
    {
        return $this->filtered($request)->count();
    }

    /** @return list<array{id: string, count: int, amount: string, data: list<array<string, mixed>>}> una columna por etapa */
    public function board(Request $request): array
    {
        $totals = $this->filtered($request)->select(['l.stage_id'])->groupBy('l.stage_id')->selectRaw('count(*) AS n, coalesce(sum(l.amount), 0) AS amount')->get()->keyBy('stage_id');
        $ranked = $this->filtered($request)->selectRaw('row_number() OVER (PARTITION BY l.stage_id ORDER BY n.due_on NULLS LAST, n.due_time NULLS LAST, l.created_at DESC, l.id) AS place');
        $cards = new Collection($this->shown($this->side->db()->query()->fromSub($ranked, 'l')->where('place', '<=', self::PER_COLUMN)->orderBy('place')->get()));

        return array_values(array_map(fn (stdClass $s): array => [
            'id' => $s->id, 'count' => (int) ($totals[$s->id]->n ?? 0), 'amount' => (string) ($totals[$s->id]->amount ?? '0'), 'data' => array_values($cards->where('stage_id', $s->id)->all()),
        ], $this->stages->all()));
    }

    /** @return list<array<string, mixed>> lo que hay que hacer, de lo más atrasado a dos meses más */
    public function agenda(Request $request): array
    {
        $tasks = $this->filtered($request)->select([])->join("{$this->side->table()}_tasks as k", 'k.lead_id', '=', 'l.id')->whereNull('k.done_at')->where('k.due_on', '<=', $this->today()->addDays(60)->toDateString())
            ->orderBy('k.due_on')->orderByRaw('k.due_time NULLS LAST')->orderBy('k.id')->select(['k.id', 'k.kind', 'k.title', 'k.due_on', 'k.due_time', 'k.url', 'l.id as lead_id', 'l.name', 'l.interest'])->get();

        return array_values($tasks->map(fn (stdClass $k): array => [...self::task($k), 'lead' => ['id' => $k->lead_id, 'name' => $k->name, 'interest' => $k->interest]])->all());
    }

    /** @return array<string, mixed> por mes, y de dónde llegan los que se ganan */
    public function forecast(Request $request): array
    {
        $month = fn (string $column): string => "to_char($column, 'YYYY-MM')";
        $open = $this->filtered($request)->select([])->whereNotIn('s.kind', ['WON', 'LOST'])->groupByRaw($month('l.close_on'))
            ->selectRaw($month('l.close_on').' AS month, coalesce(sum(l.amount), 0) AS open, coalesce(round(sum(l.amount * s.chance / 100), 2), 0) AS likely, count(*) AS n')->get()->keyBy(fn (stdClass $m): string => $m->month ?? '');
        $zone = $this->side->db()->escape($this->side->zone());
        $won = $this->filtered($request)->select([])->where('s.kind', 'WON')->where('l.closed_at', '>=', now()->subMonths(6)->startOfMonth())->groupByRaw($month("l.closed_at AT TIME ZONE $zone"))
            ->selectRaw($month("l.closed_at AT TIME ZONE $zone").' AS month, coalesce(sum(l.amount), 0) AS won')->pluck('won', 'month');
        $months = $open->keys()->merge($won->keys())->unique()->sort()->sortBy(fn (int|string $m): int => $m === '' ? 1 : 0);
        $closed = $this->filtered($request)->select([])->whereIn('s.kind', ['WON', 'LOST'])->where('l.closed_at', '>=', now()->subYear())->groupBy('l.source')->selectRaw("l.source, count(*) AS n, count(*) FILTER (WHERE s.kind = 'WON') AS won")->get();
        $times = $this->mine('moves')->where('x.entered_at', '>=', now()->subYear())->groupBy('x.stage_id')->selectRaw('x.stage_id, round(avg(extract(epoch FROM coalesce(x.left_at, now()) - x.entered_at)) / 86400, 1) AS days')->pluck('days', 'stage_id');

        return [
            'months' => array_values($months->map(fn (int|string $m): array => ['month' => $m === '' ? null : (string) $m, 'open' => (string) ($open[$m]->open ?? '0'), 'likely' => (string) ($open[$m]->likely ?? '0'), 'count' => (int) ($open[$m]->n ?? 0), 'won' => (string) ($won[$m] ?? '0')])->all()),
            'stages' => array_values(array_map(fn (stdClass $s): array => ['id' => $s->id, 'name' => $s->name, 'days' => isset($times[$s->id]) ? (float) $times[$s->id] : null], array_filter($this->stages->all(), fn (stdClass $s): bool => ! in_array($s->kind, ['WON', 'LOST'], true)))),
            'others' => $this->side->own() === null ? [] : array_values($this->wished()->limit(15)->get()->map(fn (stdClass $o): array => ['name' => $o->interest, 'count' => (int) $o->n])->all()),
            'campaigns' => $this->campaigns($request),
            'sources' => array_values($closed->sortByDesc('won')->map(fn (stdClass $r): array => ['source' => $r->source, 'closed' => (int) $r->n, 'won' => (int) $r->won])->all()),
        ];
    }

    /**
     * Qué trajo cada campaña en el último año: cuántos escribieron y cuántos terminaron comprando. En NexoSkill, también cuántas
     * instituciones ya tienen su aula.
     *
     * @return list<array{name: string, count: int, won: int, clients: int|null}>
     */
    private function campaigns(Request $request): array
    {
        $platform = $this->side->tenantId() === null;
        $found = $this->filtered($request)->select([])->whereNotNull('l.utm_campaign')->where('l.created_at', '>=', now()->subYear())->groupByRaw('lower(l.utm_campaign)')
            ->selectRaw("min(l.utm_campaign) AS name, count(*) AS n, count(*) FILTER (WHERE s.kind = 'WON') AS won, ".($platform ? 'count(DISTINCT l.client_id)' : 'null::int').' AS clients')->orderByDesc('n')->orderBy('name')->limit(30)->get();

        return array_values($found->map(fn (stdClass $c): array => ['name' => $c->name, 'count' => (int) $c->n, 'won' => (int) $c->won, 'clients' => $c->clients === null ? null : (int) $c->clients])->all());
    }

    /** @return array<string, mixed> la ficha, con su actividad de lo último a lo primero */
    public function find(string $id): array
    {
        $lead = $this->rows()->where('l.id', $id)->first() ?? abort(404);
        $of = fn (string $what): Builder => $this->mine($what)->where('x.lead_id', $id);

        return [
            ...$this->shown(new Collection([$lead]))[0],
            'message' => $lead->message, 'origin' => $lead->origin ?? null, 'ruc' => $lead->ruc, 'city' => $lead->city, 'uses_now' => $lead->uses_now, 'consented' => $lead->consented_at !== null, 'lost_reason' => $lead->lost_reason,
            'notes' => $of('notes')->orderByDesc('x.created_at')->get()->map(fn (stdClass $n): array => ['id' => $n->id, 'kind' => $n->kind, 'minutes' => $n->minutes, 'author' => $n->author, 'body' => $n->body, 'at' => $n->created_at])->all(),
            'tasks' => $of('tasks')->orderByRaw('x.done_at DESC NULLS FIRST, x.due_on, x.due_time NULLS LAST')->get()->map(self::task(...))->all(),
            'contacts' => $of('contacts')->orderBy('x.name')->get(['x.id', 'x.name', 'x.job', 'x.email', 'x.phone', 'x.part', 'x.phone_full'])->all(),
            'campaign' => array_filter(['source' => $lead->utm_source ?? null, 'medium' => $lead->utm_medium ?? null, 'campaign' => $lead->utm_campaign ?? null, 'content' => $lead->utm_content ?? null, 'term' => $lead->utm_term ?? null]) ?: null,
            'proposals' => $of('proposals')->orderByDesc('x.sent_on')->get(['x.id', 'x.title', 'x.amount', 'x.sent_on', 'x.valid_until', 'x.status', 'x.note'])->all(),
            'twins' => $this->twins($lead->email, $lead->phone, $lead->ruc, $id),
        ];
    }

    /** @return list<array{id: string, name: string, interest: string|null}> quienes tienen el mismo correo, teléfono o RUC */
    public function twins(?string $email, ?string $phone, ?string $ruc, ?string $not = null): array
    {
        // «+51 999 111 222» y «999111222» son el mismo
        $digits = substr((string) preg_replace('/\D/', '', (string) $phone), -9);
        if ($email === null && strlen($digits) < 6 && $ruc === null) {
            return [];
        }

        /** @var list<array{id: string, name: string, interest: string|null}> */
        return $this->query()->when($not !== null, fn (Builder $q) => $q->where('l.id', '<>', $not))->where(fn (Builder $w) => $w
            ->when($email !== null, fn (Builder $q) => $q->orWhere('l.email', $email))
            ->when(strlen($digits) >= 6, fn (Builder $q) => $q->orWhereRaw("right(regexp_replace(l.phone, '\\D', '', 'g'), 9) = ?", [$digits]))
            ->when($ruc !== null, fn (Builder $q) => $q->orWhere('l.ruc', $ruc)))
            ->orderByDesc('l.created_at')->limit(5)->get(['l.id', 'l.name', 'l.interest'])->map(fn (stdClass $l): array => (array) $l)->all();
    }

    /** @return array<string, mixed> */
    private function summary(): array
    {
        $today = $this->today();
        $open = fn (): Builder => $this->rows()->select([])->whereNotIn('s.kind', ['WON', 'LOST']);
        $next = $open()->where('l.close_on', '>=', $today->copy()->startOfMonth()->toDateString())->groupByRaw("to_char(l.close_on, 'YYYY-MM')")->orderBy('month')->selectRaw("to_char(l.close_on, 'YYYY-MM') AS month, coalesce(round(sum(l.amount * s.chance / 100), 2), 0) AS amount")->first();
        $closed = $this->rows()->select([])->whereIn('s.kind', ['WON', 'LOST'])->where('l.closed_at', '>=', now()->subYear())->selectRaw("count(*) AS n, count(*) FILTER (WHERE s.kind = 'WON') AS won")->first();
        $won = (int) ($closed->won ?? 0);

        return [
            'today' => $open()->where('n.due_on', '<=', $today->toDateString())->count(),
            'open' => (string) ($open()->selectRaw('coalesce(sum(l.amount), 0) AS amount')->value('amount') ?? '0'),
            'expected' => $next === null ? null : ['month' => $next->month, 'amount' => (string) $next->amount],
            // «Se gana 1 de cada 4»
            'one_of' => $won === 0 ? null : round((int) $closed?->n / $won, 1),
        ];
    }

    /** @return list<array<string, mixed>> las propias y las del equipo */
    public function views(): array
    {
        $me = $this->side->me()['id'];

        return array_values($this->mine('views')->where(fn (Builder $q) => $q->where('x.owner_id', $me)->orWhere('x.shared', true))->orderBy('x.name')->get(['x.id', 'x.name', 'x.shared', 'x.owner_id', 'x.filters_json'])
            ->map(fn (stdClass $v): array => ['id' => $v->id, 'name' => $v->name, 'shared' => $v->shared, 'mine' => $v->owner_id === $me, 'filters' => (object) (array) json_decode($v->filters_json, true)])->all());
    }

    public function today(): Carbon
    {
        return Carbon::now($this->side->zone())->startOfDay();
    }

    /** @return array<string, list<mixed>> */
    public static function filterRules(): array
    {
        return [
            'owner' => ['nullable', 'string', 'regex:/^(me|none|[0-9a-f-]{36})$/D'], 'stage' => ['nullable', 'uuid'], 'kind' => ['nullable', Rule::in(array_keys(self::KINDS))], 'source' => ['nullable', Rule::in(array_keys(self::SOURCES))],
            'plan' => ['nullable', 'string', 'max:160'], 'tag' => ['nullable', 'string', 'max:30'], 'when' => ['nullable', Rule::in(self::WHEN)], 'q' => ['nullable', 'string', 'max:100'], 'campaign' => ['nullable', 'string', 'max:150'], 'country' => ['nullable', Rule::in(Country::codes())], 'job' => ['nullable', 'string', 'max:80'], 'area' => ['nullable', 'uuid'], 'own' => ['nullable', 'array', 'max:20'], 'own.*' => ['nullable', 'string', 'max:100'],
        ];
    }

    /** Lo que la gente pide y no se ofrece, de lo más pedido a lo menos. */
    private function wished(): Builder
    {
        return $this->query()->whereNotNull('l.interest')->whereNull('l.course_id')->whereNull('l.bundle_id')->groupByRaw('lower(l.interest)')->selectRaw('min(l.interest) AS interest, count(*) AS n')->orderByDesc('n')->orderBy('interest');
    }

    private function filtered(Request $request): Builder
    {
        $request->validate(self::filterRules());
        $is = fn (string $name): string => $request->string($name)->squish()->value();
        $search = '%'.addcslashes($is('q'), '%_\\').'%';
        $today = $this->today()->toDateString();
        $platform = $this->side->tenantId() === null;
        $query = $this->rows();
        match ($is('owner')) {
            '' => null,
            'me' => $query->where('l.owner_id', $this->side->me()['id']),
            'none' => $query->whereNull('l.owner_id'),
            default => $query->where('l.owner_id', $is('owner')),
        };
        match ($is('when')) {
            'NEW7' => $query->where('l.created_at', '>=', now()->subDays(7)),
            'NEW30' => $query->where('l.created_at', '>=', now()->subDays(30)),
            'QUIET7' => $query->whereNotIn('s.kind', ['WON', 'LOST'])->whereRaw('coalesce(c.last_at, l.created_at) < ?', [now()->subDays(7)]),
            'TODAY' => $query->where('n.due_on', '<=', $today),
            'LATE' => $query->where('n.due_on', '<', $today),
            'NONE' => $query->whereNotIn('s.kind', ['WON', 'LOST'])->whereNull('n.id'),
            default => null,
        };

        foreach ($platform ? [] : $request->array('own') as $field => $value) {
            is_string($value) && trim($value) !== '' && Str::isUuid($field) && $query->whereExists(fn (Builder $v) => $v->from('own_values as v')->whereColumn('v.lead_id', 'l.id')->where('v.field_id', $field)->whereLike('v.value', '%'.addcslashes(trim($value), '%_\\').'%'));
        }

        // La elegida y las que tiene dentro
        $area = fn (Builder $k) => $k->from('course_categories')->where(fn (Builder $w) => $w->where('id', $is('area'))->orWhere('parent_id', $is('area')))->select('id');
        // A quién anunciarle un curso de esa categoría: quien la eligió en el dato que recomienda, o ya preguntó por uno de sus cursos
        $query->when(! $platform && $is('area') !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w
            ->whereExists(fn (Builder $v) => $v->from('own_values as i')->join('own_choice_categories as k', fn ($j) => $j->on('k.field_id', '=', 'i.field_id')->on('k.choice', '=', 'i.value'))->whereColumn('i.lead_id', 'l.id')->whereIn('k.category_id', $area))
            ->orWhereExists(fn (Builder $c) => $c->from('courses as o')->join('course_categories as g', 'g.name', '=', 'o.category')->whereColumn('o.id', 'l.course_id')->whereIn('g.id', $area))));

        $query->when($is('campaign') !== '', fn (Builder $q) => $q->whereRaw('lower(l.utm_campaign) = lower(?)', [$is('campaign')]))
            ->when($is('country') !== '', fn (Builder $q) => $q->whereRaw('l.phone_full ~ ?', [Country::pattern($is('country'))]))
            // «gerente» encuentra a «Gerente de planta»: es el cargo de cualquiera de sus contactos
            ->when($is('job') !== '', fn (Builder $q) => $q->whereExists(fn (Builder $c) => $c->from("{$this->side->table()}_contacts as j")->whereColumn('j.lead_id', 'l.id')->where('j.job', 'ilike', '%'.addcslashes($is('job'), '%_\\').'%')));

        return $query->when($is('stage') !== '', fn (Builder $q) => $q->where('l.stage_id', $is('stage')))
            ->when($platform && $is('kind') !== '', fn (Builder $q) => $q->where('l.kind', $is('kind')))
            ->when($is('source') !== '', fn (Builder $q) => $q->where('l.source', $is('source')))
            // Una institución no vende planes de NexoSkill: filtra por lo que le interesa a la persona
            ->when($is('plan') !== '', fn (Builder $q) => $q->whereRaw($platform ? 'l.plan = ?' : 'lower(l.interest) = lower(?)', [$is('plan')]))
            ->when($is('tag') !== '', fn (Builder $q) => $q->whereRaw('? = ANY (l.tags)', [$is('tag')]))
            ->when($search !== '%%', fn (Builder $q) => $q->where(fn (Builder $w) => $w->where('l.name', 'ilike', $search)->orWhere('l.email', 'ilike', $search)->orWhere('l.phone', 'like', $search)->orWhere('l.interest', 'ilike', $search)->orWhere('l.ruc', 'like', $search)->when(! $platform, fn (Builder $c) => $c->orWhere('l.company', 'ilike', $search))));
    }

    /** @return list<string> de qué países son los teléfonos que hay */
    private function countries(): array
    {
        // Con cuatro cifras basta para saberlo
        $starts = $this->query()->whereNotNull('l.phone_full')->selectRaw('DISTINCT left(l.phone_full, 4) AS start')->pluck('start')->all();

        return array_values(array_unique(array_filter(array_map(fn (mixed $start): ?string => Country::of((string) $start), $starts))));
    }

    /** Los que tienen teléfono y no se sabe de qué país es. */
    private function unsure(): Builder
    {
        return $this->query()->whereNotNull('l.phone')->whereNull('l.phone_full');
    }

    public function countUnsure(): int
    {
        return $this->unsure()->count();
    }

    /** @return list<array{id: string, name: string, phone: string}> */
    public function unsurePhones(): array
    {
        return array_values($this->unsure()->orderByDesc('l.created_at')->limit(500)->get(['l.id', 'l.name', 'l.phone'])->map(fn (stdClass $l): array => ['id' => $l->id, 'name' => $l->name, 'phone' => $l->phone])->all());
    }

    /**
     * De los que cumplen el filtro, a quién se le puede mandar publicidad y por qué a los demás no.
     *
     * @param  'EMAIL'|'WHATSAPP'  $channel
     * @return array{total: int, can: list<stdClass>, without: array{refused: int, unasked: int, address: int}}
     */
    public function audience(Request $request, string $channel): array
    {
        $to = $channel === 'EMAIL' ? 'email' : 'phone_full';
        $all = $this->filtered($request)->orderBy('l.created_at')->orderBy('l.id')->limit(10000)->get();
        $why = ['refused' => 0, 'unasked' => 0, 'address' => 0];
        $can = [];
        $seen = [];
        foreach ($all as $l) {
            // Dos fichas con el mismo correo reciben uno solo
            if ($l->no_contact) {
                $why['refused']++;
            } elseif ($l->consented_at === null) {
                $why['unasked']++;
            } elseif ($l->$to === null || isset($seen[$l->$to])) {
                $why['address']++;
            } else {
                $seen[$l->$to] = true;
                $can[] = $l;
            }
        }

        return ['total' => count($all), 'can' => $can, 'without' => $why];
    }

    /** Cada prospecto con su etapa, lo próximo que hay que hacer y cuándo se le habló por última vez. */
    private function rows(): Builder
    {
        $table = $this->side->table();

        return $this->query()->join("{$table}_stages as s", 's.id', '=', 'l.stage_id')
            ->leftJoinLateral($this->side->db()->table("{$table}_tasks")->whereColumn('lead_id', 'l.id')->whereNull('done_at')->orderBy('due_on')->orderByRaw('due_time NULLS LAST')->limit(1)->select(['id', 'kind', 'title', 'due_on', 'due_time']), 'n')
            ->leftJoinLateral($this->side->db()->table("{$table}_notes")->whereColumn('lead_id', 'l.id')->where('kind', '<>', 'SYSTEM')->selectRaw('max(created_at) AS last_at'), 'c')
            ->select('l.*')->addSelect(['n.id as next_id', 'n.kind as next_kind', 'n.title as next_title', 'n.due_on as next_on', 'n.due_time as next_time', 'c.last_at']);
    }

    private function query(): Builder
    {
        return $this->side->db()->table("{$this->side->table()} as l")->when($this->side->tenantId() !== null, fn (Builder $q) => $q->where('l.tenant_id', $this->side->tenantId()));
    }

    private function mine(string $what): Builder
    {
        return $this->side->db()->table("{$this->side->table()}_$what as x")->when($this->side->tenantId() !== null, fn (Builder $q) => $q->where('x.tenant_id', $this->side->tenantId()));
    }

    /**
     * @param  Collection<int, stdClass>  $rows
     * @return list<array<string, mixed>>
     */
    private function shown(Collection $rows): array
    {
        $staff = $this->side->staff();
        $own = $this->side->own()?->of('LEAD', array_values($rows->pluck('id')->all())) ?? [];

        return array_values($rows->map(fn (stdClass $l): array => [
            'first_name' => $l->first_name ?? $l->name, 'last_name' => $l->last_name ?? null, 'product' => $l->course_id ?? $l->bundle_id ?? $l->plan_id ?? null, 'own' => (object) ($own[$l->id] ?? []),
            'id' => $l->id, 'name' => $l->name, 'email' => $l->email, 'phone' => $l->phone, 'phone_full' => $l->phone_full ?? null, 'interest' => $l->interest, 'company' => $l->company ?? null, 'size' => $l->size, 'source' => $l->source, 'kind' => $l->kind ?? null,
            'stage_id' => $l->stage_id, 'owner_id' => $l->owner_id, 'owner' => $l->owner_id === null ? null : ($staff[$l->owner_id] ?? 'Ya no atiende'), 'amount' => $l->amount, 'close_on' => $l->close_on, 'plan' => $l->plan,
            'tags' => TicketFlow::words($l->tags), 'no_contact' => $l->no_contact, 'client_id' => $l->client_id ?? null, 'trial_until' => $l->trial_until ?? null, 'at' => $l->created_at, 'last_at' => $l->last_at,
            'next' => $l->next_id === null ? null : ['id' => $l->next_id, 'kind' => $l->next_kind, 'title' => $l->next_title, 'on' => $l->next_on, 'time' => $l->next_time === null ? null : substr($l->next_time, 0, 5)],
        ])->all());
    }

    /** @return array<string, mixed> */
    private static function task(stdClass $k): array
    {
        return ['id' => $k->id, 'kind' => $k->kind, 'title' => $k->title, 'on' => $k->due_on, 'time' => $k->due_time === null ? null : substr($k->due_time, 0, 5), 'url' => $k->url, 'done' => ($k->done_at ?? null) !== null];
    }
}
