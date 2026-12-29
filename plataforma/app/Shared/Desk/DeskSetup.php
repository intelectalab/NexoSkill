<?php

declare(strict_types=1);

namespace App\Shared\Desk;

use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Las áreas con sus tiempos, quién atiende cada una, las vacaciones y las respuestas guardadas. */
final readonly class DeskSetup
{
    private const array TEXTS = [
        'name.*' => 'Escribe el nombre, en hasta 40 letras.', 'hours.*' => 'Escribe las horas, entre 1 y 500.', 'days.*' => 'Elige al menos un día.', 'opens.*' => 'Elige a qué hora empieza.', 'closes.*' => 'Tiene que terminar después de empezar.',
        'people.*' => 'Elige a quienes atienden.', 'lead_id.*' => 'Quien dirige tiene que atender el área.', 'title.*' => 'Escribe el título, en hasta 80 letras.', 'body.*' => 'Escribe la respuesta, en hasta 5000 letras.', 'away_until.*' => 'Elige una fecha.',
    ];

    public function __construct(private DeskSide $side) {}

    /** @return array<string, mixed> */
    public function all(): array
    {
        $people = $this->table('area_people')->get(['area_id', 'person_id', 'leads', 'away_until']);
        $away = $people->pluck('away_until', 'person_id');
        $staff = $this->side->staff();

        return [
            'me' => $this->side->me(),
            'areas' => array_values($this->table('areas')->orderBy('position')->orderBy('name')->get()->map(fn (stdClass $a): array => [
                'id' => $a->id, 'name' => $a->name, 'topics' => TicketFlow::words($a->topics), 'share' => $a->share, 'days' => TicketFlow::numbers($a->days), 'opens' => substr($a->opens, 0, 5), 'closes' => substr($a->closes, 0, 5),
                'hours' => ['URGENT' => $a->urgent_hours, 'HIGH' => $a->high_hours, 'MEDIUM' => $a->medium_hours, 'LOW' => $a->low_hours],
                'people' => array_values($people->where('area_id', $a->id)->filter(fn (stdClass $p): bool => isset($staff[$p->person_id]))->pluck('person_id')->all()),
                'lead_id' => $people->where('area_id', $a->id)->firstWhere('leads', true)?->person_id,
            ])->all()),
            'people' => array_map(fn (string $id, string $name): array => ['id' => $id, 'name' => $name, 'away_until' => $away[$id] ?? null], array_keys($staff), $staff),
            'holidays' => array_values($this->table('holidays')->where('day', '>=', now('America/Lima')->startOfYear()->toDateString())->orderBy('day')->get(['day', 'name'])->all()),
            'replies' => array_values($this->table('replies')->orderBy('title')->get(['id', 'title', 'body'])->all()),
        ];
    }

    /** @param list<string> $topics los que existen */
    public function saveArea(Request $request, ?string $id, array $topics): void
    {
        $request->validate([
            'name' => ['required', 'string', 'max:40'], 'topics' => ['array'], 'topics.*' => [Rule::in($topics)], 'share' => ['required', Rule::in(['MANUAL', 'LEAST'])],
            'hours' => ['required', 'array:URGENT,HIGH,MEDIUM,LOW'], ...array_fill_keys(array_map(fn (string $p): string => "hours.$p", TicketFlow::PRIORITIES), ['required', 'integer', 'between:1,500']),
            'days' => ['required', 'array', 'min:1', 'max:7'], 'days.*' => ['integer', 'between:1,7', 'distinct'], 'opens' => ['required', 'date_format:H:i'], 'closes' => ['required', 'date_format:H:i', 'after:opens'],
            'people' => ['array', 'max:200'], 'people.*' => ['uuid', 'distinct', Rule::in(array_keys($this->side->staff()))], 'lead_id' => ['nullable', 'uuid', 'in_array:people.*'],
        ], self::TEXTS);
        /** @var array{name: string, topics?: list<string>, share: string, hours: array<string, int>, days: list<int|string>, opens: string, closes: string, people?: list<string>, lead_id?: string|null} $in */
        $in = $request->all();
        $name = Str::squish($in['name']);
        if ($this->table('areas')->where('name', $name)->when($id !== null, fn (Builder $q) => $q->where('id', '<>', $id))->exists()) {
            throw ValidationException::withMessages(['name' => 'Ya hay un área con ese nombre.']);
        }
        $this->side->db()->transaction(function () use ($in, $id, $name): void {
            $area = $id ?? (string) Str::uuid();
            $topics = $in['topics'] ?? [];
            $values = ['name' => $name, 'topics' => TicketFlow::toArray($topics), 'share' => $in['share'], 'days' => TicketFlow::toArray(array_map(intval(...), $in['days'])), 'opens' => $in['opens'], 'closes' => $in['closes'],
                'urgent_hours' => $in['hours']['URGENT'], 'high_hours' => $in['hours']['HIGH'], 'medium_hours' => $in['hours']['MEDIUM'], 'low_hours' => $in['hours']['LOW']];
            // Un tema llega a una sola área
            foreach ($topics as $topic) {
                $this->table('areas')->where('id', '<>', $area)->update(['topics' => $this->side->db()->raw('array_remove(topics, '.$this->side->db()->escape($topic).')')]);
            }
            if ($id === null) {
                $this->table('areas')->insert([...$values, ...$this->owner(), 'id' => $area, 'position' => (int) $this->table('areas')->max('position') + 1]);
            } else {
                $this->table('areas')->where('id', $area)->update($values) === 1 || abort(404);
            }
            $away = $this->table('area_people')->pluck('away_until', 'person_id');
            $this->table('area_people')->where('area_id', $area)->delete();
            $this->table('area_people')->insert(array_map(fn (string $p): array => [...$this->owner(), 'area_id' => $area, 'person_id' => $p, 'leads' => $p === ($in['lead_id'] ?? null), 'away_until' => $away[$p] ?? null], $in['people'] ?? []));
        });
    }

    public function removeArea(string $id): void
    {
        $column = $this->side->isPlatform() ? 'platform_area_id' : 'area_id';
        if ($this->side->db()->table('support_tickets')->where($column, $id)->exists()) {
            throw ValidationException::withMessages(['area' => 'Esta área ya tiene consultas. Puedes cambiarle el nombre.']);
        }
        $this->table('areas')->where('id', $id)->delete() === 1 || abort(404);
    }

    public function away(Request $request, string $person): void
    {
        $request->validate(['away_until' => ['nullable', 'date_format:Y-m-d']], self::TEXTS);
        $this->table('area_people')->where('person_id', $person)->update(['away_until' => $request->input('away_until')]);
    }

    /** Los de este año en adelante. Rige para lo que se pregunte desde ahora: un plazo ya dado no cambia. */
    public function saveHolidays(Request $request): void
    {
        $from = now('America/Lima')->startOfYear()->toDateString();
        $request->validate(['holidays' => ['present', 'array', 'max:200'], 'holidays.*.day' => ['required', 'date_format:Y-m-d', 'distinct', "after_or_equal:$from", 'before:'.now()->addYears(3)->toDateString()], 'holidays.*.name' => ['required', 'string', 'max:80']],
            ['holidays.*.day.distinct' => 'Ese día ya está en la lista.', 'holidays.*.day.*' => 'Elige un día de este año en adelante.', 'holidays.*.name.*' => 'Escribe qué se celebra, en hasta 80 letras.']);
        /** @var list<array{day: string, name: string}> $days */
        $days = array_values($request->array('holidays'));
        $this->side->db()->transaction(function () use ($days, $from): void {
            $this->table('holidays')->where('day', '>=', $from)->delete();
            $this->table('holidays')->insert(array_map(fn (array $d): array => [...$this->owner(), 'day' => $d['day'], 'name' => Str::squish($d['name'])], $days));
        });
    }

    public function saveReply(Request $request, ?string $id): void
    {
        $request->validate(['title' => ['required', 'string', 'max:80'], 'body' => ['required', 'string', 'max:5000']], self::TEXTS);
        $values = ['title' => $request->string('title')->squish()->value(), 'body' => $request->string('body')->trim()->value()];
        if ($this->table('replies')->where('title', $values['title'])->when($id !== null, fn (Builder $q) => $q->where('id', '<>', $id))->exists()) {
            throw ValidationException::withMessages(['title' => 'Ya hay una con ese título.']);
        }
        $id === null ? $this->table('replies')->insert([...$values, ...$this->owner()]) : $this->table('replies')->where('id', $id)->update($values);
    }

    public function removeReply(string $id): void
    {
        $this->table('replies')->where('id', $id)->delete();
    }

    private function table(string $name): Builder
    {
        return $this->side->db()->table(($this->side->isPlatform() ? 'platform_' : '')."support_$name");
    }

    /** @return array<string, mixed> */
    private function owner(): array
    {
        return $this->side->isPlatform() ? [] : ['tenant_id' => $this->side->db()->raw('app.tenant_id()')];
    }
}
