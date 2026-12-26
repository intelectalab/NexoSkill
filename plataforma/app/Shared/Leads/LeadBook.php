<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Las personas interesadas: en los cursos de una institución o en NexoSkill. De qué hablaron, en qué etapa están y qué sigue. */
final readonly class LeadBook
{
    public const array STAGES = ['NEW', 'TALKING', 'PROPOSAL', 'WON', 'LOST'];

    private const array TEXTS = [
        'name.*' => 'Escribe el nombre, en hasta 120 letras.', 'email.*' => 'Escribe un correo válido.', 'phone.*' => 'Escribe solo números, hasta 20.', 'interest.*' => 'Admite hasta 160 letras.',
        'size.*' => 'Escribe un número.', 'message.*' => 'Admite hasta 1000 letras.', 'consent.*' => 'Marca esta casilla para que podamos escribirte.',
        'stage.*' => 'Elige una etapa.', 'next_step.*' => 'Escribe qué harás, en hasta 160 letras.', 'next_on.*' => 'Elige qué día.', 'body.*' => 'Escribe la nota, en hasta 1000 letras.',
    ];

    /** @param string|null $tenantId null: los de NexoSkill */
    public function __construct(private Connection $db, private string $table, private ?string $tenantId = null) {}

    /** @return array<string, string|int|null> */
    public static function read(Request $request, bool $fromWeb): array
    {
        $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['nullable', 'string', 'email', 'max:254'],
            'phone' => ['nullable', 'string', 'max:20', 'regex:/^[0-9 +()-]+$/D'],
            'interest' => ['nullable', 'string', 'max:160'],
            'size' => ['nullable', 'integer', 'between:1,1000000'],
            'message' => ['nullable', 'string', 'max:1000'],
            'consent' => $fromWeb ? ['accepted'] : ['nullable', 'boolean'],
        ], self::TEXTS);
        $clean = [];
        foreach (['name', 'email', 'phone', 'interest', 'message'] as $field) {
            $clean[$field] = $request->string($field)->trim()->value() ?: null;
        }
        if ($clean['email'] === null && $clean['phone'] === null) {
            throw ValidationException::withMessages(['email' => 'Falta un correo o un teléfono.']);
        }

        return [...$clean, 'email' => $clean['email'] === null ? null : mb_strtolower($clean['email']), 'size' => $request->integer('size') ?: null,
            'source' => $fromWeb ? 'WEB' : 'MANUAL', 'consented_at' => $request->boolean('consent') ? now()->toIso8601String() : null];
    }

    /** @param array<string, string|int|null> $lead */
    public function add(array $lead): string
    {
        $id = (string) Str::uuid();
        $this->db->table($this->table)->insert([...$lead, ...$this->owner(), 'id' => $id]);

        return $id;
    }

    /** @return array{data: list<array<string, mixed>>, counts: array<string, int>, meta: array{total: int, page: int, pages: int}} */
    public function page(Request $request): array
    {
        $request->validate(['stage' => ['nullable', Rule::in(self::STAGES)], 'q' => ['nullable', 'string', 'max:100'], 'page' => ['nullable', 'integer', 'between:1,100000']]);
        $search = '%'.addcslashes($request->string('q')->squish()->value(), '%_\\').'%';
        $page = $this->query()->where('stage', $request->string('stage')->value() ?: 'NEW')
            ->when($search !== '%%', fn (Builder $q) => $q->where(fn (Builder $w) => $w->where('name', 'ilike', $search)->orWhere('email', 'ilike', $search)->orWhere('phone', 'like', $search)->orWhere('interest', 'ilike', $search)))
            // Primero, a quien hay que escribir antes
            ->orderByRaw('next_on nulls last')->orderByDesc('created_at')->orderBy('id')->paginate(25);
        $counts = $this->query()->groupBy('stage')->selectRaw('stage, count(*) as n')->pluck('n', 'stage')->map(fn (mixed $n): int => is_numeric($n) ? (int) $n : 0)->all();

        return ['data' => array_values(array_map(self::shown(...), $page->items())), 'counts' => [...array_fill_keys(self::STAGES, 0), ...$counts], 'meta' => ['total' => $page->total(), 'page' => $page->currentPage(), 'pages' => $page->lastPage()]];
    }

    /** @return array<string, mixed> con su historial, de lo último a lo primero */
    public function find(string $id): array
    {
        $lead = $this->row($id);
        $notes = $this->db->table("{$this->table}_notes")->where('lead_id', $id)->orderByDesc('created_at')->limit(200)->get(['author', 'body', 'created_at']);

        return [...self::shown($lead), 'notes' => $notes->map(fn (stdClass $n): array => ['author' => $n->author, 'body' => $n->body, 'at' => $n->created_at])->all()];
    }

    /**
     * La etapa y lo que sigue. Un cambio de etapa queda en el historial.
     *
     * @param  array<string, string>  $names  cómo se llama cada etapa
     */
    public function change(Request $request, string $id, string $author, array $names): void
    {
        $request->validate(['stage' => ['required', Rule::in(self::STAGES)], 'next_step' => ['nullable', 'string', 'max:160', 'required_with:next_on'], 'next_on' => ['nullable', 'date_format:Y-m-d', 'required_with:next_step']], self::TEXTS);
        $stage = $request->string('stage')->value();
        $open = ! in_array($stage, ['WON', 'LOST'], true);
        $this->db->transaction(function () use ($request, $id, $author, $names, $stage, $open): void {
            $lead = $this->query()->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            // Cerrado, ya no queda nada por hacer
            $this->query()->where('id', $id)->update(['stage' => $stage, 'next_step' => $open ? $request->string('next_step')->trim()->value() ?: null : null, 'next_on' => $open ? $request->string('next_on')->value() ?: null : null]);
            $lead->stage === $stage || $this->write($id, $author, "Pasó de «{$names[$lead->stage]}» a «{$names[$stage]}».");
        });
    }

    public function note(Request $request, string $id, string $author): void
    {
        $request->validate(['body' => ['required', 'string', 'max:4000']], self::TEXTS);
        $this->row($id);
        $this->write($id, $author, $request->string('body')->trim()->value());
    }

    /** Si alguien pide que borren sus datos, se borran con todo su historial. */
    public function delete(string $id): string
    {
        $name = (string) $this->row($id)->name;
        $this->query()->where('id', $id)->delete();

        return $name;
    }

    private function write(string $id, string $author, string $body): void
    {
        $this->db->table("{$this->table}_notes")->insert([...$this->owner(), 'lead_id' => $id, 'author' => $author, 'body' => $body]);
    }

    private function row(string $id): stdClass
    {
        return $this->query()->where('id', $id)->first() ?? abort(404);
    }

    /** @return array{tenant_id?: string} */
    private function owner(): array
    {
        return $this->tenantId === null ? [] : ['tenant_id' => $this->tenantId];
    }

    private function query(): Builder
    {
        return $this->db->table($this->table)->when($this->tenantId !== null, fn (Builder $q) => $q->where('tenant_id', $this->tenantId));
    }

    /** @return array<string, mixed> */
    private static function shown(stdClass $l): array
    {
        return [
            'id' => $l->id, 'name' => $l->name, 'email' => $l->email, 'phone' => $l->phone, 'interest' => $l->interest, 'size' => $l->size, 'message' => $l->message, 'source' => $l->source,
            // Solo las tienen los de NexoSkill
            'kind' => $l->kind ?? null, 'origin' => $l->origin ?? null, 'stage' => $l->stage,
            'next_step' => $l->next_step, 'next_on' => $l->next_on, 'late' => $l->next_on !== null && $l->next_on < Carbon::now('America/Lima')->toDateString(), 'consented' => $l->consented_at !== null, 'at' => $l->created_at,
        ];
    }
}
