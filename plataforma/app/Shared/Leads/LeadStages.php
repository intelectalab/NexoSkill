<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Las etapas por las que pasa un prospecto. Se cambian de nombre y de orden, y se agregan otras. */
final readonly class LeadStages
{
    public function __construct(private LeadSide $side) {}

    /** @return array<string, stdClass> por su identificador, en orden: id, name, kind, chance */
    public function all(): array
    {
        $stages = $this->table()->orderBy('position')->orderBy('name')->get(['id', 'name', 'kind', 'chance']);
        if ($stages->isEmpty()) {
            $this->start();
            $stages = $this->table()->orderBy('position')->orderBy('name')->get(['id', 'name', 'kind', 'chance']);
        }

        /** @var array<string, stdClass> */
        return $stages->keyBy('id')->all();
    }

    /** @return string la de quien llega */
    public function first(): string
    {
        return $this->of('NEW') ?? abort(500);
    }

    /** @param 'NEW'|'TRIAL'|'WON'|'LOST' $kind */
    public function of(string $kind): ?string
    {
        foreach ($this->all() as $id => $stage) {
            if ($stage->kind === $kind) {
                return $id;
            }
        }

        return null;
    }

    /** Guarda la lista completa, en su orden. Una etapa con prospectos no se quita. */
    public function save(Request $request): void
    {
        $request->validate([
            'stages' => ['required', 'array', 'min:3', 'max:15'], 'stages.*.id' => ['nullable', 'uuid', 'distinct'],
            'stages.*.name' => ['required', 'string', 'max:40', 'distinct:ignore_case'], 'stages.*.chance' => ['required', 'integer', 'between:0,100'],
        ], ['stages.*.name.distinct' => 'Hay dos etapas con el mismo nombre.', 'stages.*.name.*' => 'Escribe el nombre, en hasta 40 letras.', 'stages.*.chance.*' => 'Escribe un número del 0 al 100.', 'stages.*' => 'Deja entre 3 y 15 etapas.']);
        /** @var list<array{id?: string|null, name: string, chance: int|string}> $wanted */
        $wanted = array_values($request->array('stages'));
        $now = $this->all();
        $this->side->db()->transaction(function () use ($wanted, $now): void {
            $kept = array_filter(array_column($wanted, 'id'));
            array_diff($kept, array_keys($now)) === [] || abort(404);
            foreach (array_diff_key($now, array_flip($kept)) as $id => $gone) {
                if ($gone->kind !== 'OPEN' && $gone->kind !== 'TRIAL') {
                    throw ValidationException::withMessages(['stages' => "«{$gone->name}» no se puede quitar. Puedes cambiarle el nombre."]);
                }
                $used = $this->side->db()->table($this->side->table())->where('stage_id', $id)->count();
                if ($used > 0) {
                    throw ValidationException::withMessages(['stages' => "«{$gone->name}» tiene ".($used === 1 ? 'un prospecto' : "$used prospectos").'. Pásalos a otra etapa y vuelve a quitarla.']);
                }
                $this->table()->where('id', $id)->delete();
            }
            // Primero un nombre que no choque: dos etapas pueden intercambiar los suyos
            foreach ($kept as $id) {
                $this->table()->where('id', $id)->update(['name' => Str::limit($id, 40, '')]);
            }
            foreach ($wanted as $i => $stage) {
                $id = $stage['id'] ?? null;
                $kind = $id === null ? 'OPEN' : $now[$id]->kind;
                $values = ['name' => Str::squish($stage['name']), 'position' => $i + 1, 'chance' => match ($kind) {
                    'WON' => 100, 'LOST' => 0, default => (int) $stage['chance'],
                }];
                $id === null ? $this->table()->insert([...$this->owner(), ...$values, 'id' => (string) Str::uuid()]) : $this->table()->where('id', $id)->update($values);
            }
        });
    }

    private function start(): void
    {
        $rows = [];
        foreach ($this->side->firstStages() as $i => $stage) {
            $rows[] = [...$this->owner(), ...$stage, 'id' => (string) Str::uuid(), 'position' => $i + 1];
        }
        $this->side->db()->table("{$this->side->table()}_stages")->insertOrIgnore($rows);
    }

    /** @return array{tenant_id?: string} */
    private function owner(): array
    {
        $tenant = $this->side->tenantId();

        return $tenant === null ? [] : ['tenant_id' => $tenant];
    }

    private function table(): Builder
    {
        return $this->side->db()->table("{$this->side->table()}_stages")->when($this->side->tenantId() !== null, fn (Builder $q) => $q->where('tenant_id', $this->side->tenantId()));
    }
}
