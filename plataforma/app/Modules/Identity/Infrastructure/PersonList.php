<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Modules\Identity\Domain\Role;
use Closure;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Las personas de la institución, como las ve su administrador. */
final class PersonList
{
    /** Por qué columna se puede ordenar. */
    public const array SORTS = ['name' => ['u.last_name', 'u.first_name'], 'seen' => ['u.last_seen_at'], 'since' => ['u.created_at'], 'status' => ['u.status'], 'document' => ['u.document_number'], 'phone' => ['u.phone']];

    /**
     * @param  Role|null  $role  null: de todos los tipos
     * @param  array{role_id?: string|null, status?: string|null, seen?: string|null, since?: string|null, own?: array<string, string>, admins?: bool, sort?: string|null, down?: bool, per?: int}  $filter
     * @return LengthAwarePaginator<int, stdClass>
     */
    public function search(?Role $role, string $text, bool $pending = false, array $filter = []): LengthAwarePaginator
    {
        $query = $this->query()->when($role !== null, fn (Builder $q) => $q->whereExists(self::holds('r2.base_role', (string) $role?->value)))
            ->when(! ($filter['admins'] ?? true), fn (Builder $q) => $q->where('r.base_role', '<>', Role::Administrator->value))
            ->when($filter['role_id'] ?? null, fn (Builder $q, string $id) => $q->whereExists(self::holds('r2.id', $id)))
            ->when($filter['status'] ?? null, fn (Builder $q, string $status) => $q->where('u.status', $status))
            ->when($filter['since'] ?? null, fn (Builder $q, string $day) => $q->where('u.created_at', '>=', $day))
            ->when($filter['seen'] ?? null, fn (Builder $q, string $seen) => $seen === 'NEVER' ? $q->whereNull('u.last_seen_at')
                // Quien nunca entró tampoco entró en ese tiempo, si su cuenta ya existía
                : $q->where(fn (Builder $w) => $w->where('u.last_seen_at', '<', now()->subDays((int) $seen))->orWhere(fn (Builder $n) => $n->whereNull('u.last_seen_at')->where('u.created_at', '<', now()->subDays((int) $seen)))));
        foreach ($filter['own'] ?? [] as $field => $value) {
            $query->whereExists(fn (Builder $v) => $v->from('own_values as v')->whereColumn('v.user_id', 'u.id')->where('v.field_id', $field)->whereLike('v.value', '%'.addcslashes($value, '%_\\').'%'));
        }

        if ($pending) {
            $query->whereExists(fn (Builder $g) => $g->from('guardian_links as g')->whereColumn('g.guardian_user_id', 'u.id')->whereNull('g.verified_at'));
        }

        // Cada palabra puede estar en el nombre, el apellido, el correo o el código; a una familia también se la busca por su hijo
        foreach (array_slice(array_filter(explode(' ', $text), fn (string $word): bool => $word !== ''), 0, 6) as $word) {
            $like = '%'.addcslashes($word, '%_\\').'%';
            $query->where(fn (Builder $w) => $w->whereLike('u.first_name', $like)->orWhereLike('u.last_name', $like)
                ->orWhereLike('u.email', $like)->orWhereLike('p.student_code', $like)->orWhereLike('u.document_number', $like)->orWhereLike('u.phone', $like)
                ->when($role === null || $role === Role::Parent, fn (Builder $f) => $f->orWhereExists(fn (Builder $g) => $g->from('guardian_links as g')->join('users as s', 's.id', '=', 'g.student_user_id')
                    ->whereColumn('g.guardian_user_id', 'u.id')->where(fn (Builder $n) => $n->whereLike('s.first_name', $like)->orWhereLike('s.last_name', $like)))));
        }

        $down = $filter['down'] ?? false;
        // Por documento o por teléfono, quien no lo tiene va siempre al final
        $blank = in_array($filter['sort'] ?? null, ['document', 'phone'], true) ? 'last' : 'first';
        foreach (self::SORTS[$filter['sort'] ?? 'name'] ?? self::SORTS['name'] as $column) {
            $query->orderByRaw($column.($down ? ' desc nulls last' : " asc nulls $blank"));
        }

        return $query->orderBy('u.last_name')->orderBy('u.first_name')->orderBy('u.id')->paginate($filter['per'] ?? 25);
    }

    public function find(string $id): ?stdClass
    {
        return $this->query()->where('u.id', $id)->first();
    }

    private function query(): Builder
    {
        return DB::table('users as u')
            ->join('learner_profiles as p', 'p.user_id', '=', 'u.id')
            // Cada persona una sola vez, aunque tenga dos roles. El del personal manda: con él se protege su cuenta
            ->joinLateral(DB::table('user_roles as x')->join('roles as r1', 'r1.id', '=', 'x.role_id')->whereColumn('x.user_id', 'u.id')
                ->orderByRaw("array_position(array['COORDINATOR','TEACHER','STUDENT','PARENT'], r1.base_role::text)")->limit(1)->select(['r1.id', 'r1.name', 'r1.base_role']), 'r')
            ->leftJoin('consents as c', fn ($join) => $join->on('c.subject_user_id', '=', 'u.id')->where('c.purpose', 'MINOR_PROCESSING')->whereNull('c.revoked_at'))
            ->select(['u.id', 'u.first_name', 'u.last_name', 'u.email', 'u.status', 'u.last_login_at', 'u.created_at', 'u.last_seen_at', 'u.phone', 'u.phone_full', 'u.document_type', 'u.document_number', 'p.birth_date', 'p.student_code', 'r.base_role', 'r.id as role_id', 'r.name as role_name', 'c.guardian_name', 'c.guardian_relationship', 'c.guardian_document'])
            ->selectRaw('app.needs_authorization(u.id) as needs_authorization')
            ->selectRaw("(select json_agg(json_build_object('id', r2.id, 'name', r2.name, 'role', r2.base_role) order by array_position(array['STUDENT','TEACHER','COORDINATOR','PARENT'], r2.base_role::text)) from user_roles x2 join roles r2 on r2.id = x2.role_id where x2.user_id = u.id) as roles");
    }

    /** @return Closure(Builder): Builder que tenga ese rol, sea o no el único */
    private static function holds(string $column, string $value): Closure
    {
        return fn (Builder $q): Builder => $q->from('user_roles as x2')->join('roles as r2', 'r2.id', '=', 'x2.role_id')->whereColumn('x2.user_id', 'u.id')->where($column, $value);
    }
}
