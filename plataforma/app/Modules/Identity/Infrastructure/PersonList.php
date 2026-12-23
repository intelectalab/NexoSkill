<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Modules\Identity\Domain\Role;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Las personas de la institución, como las ve su administrador. */
final class PersonList
{
    /** @return LengthAwarePaginator<int, stdClass> */
    public function search(Role $role, string $text, bool $pending = false): LengthAwarePaginator
    {
        $query = $this->query()->where('r.base_role', $role->value);

        if ($pending) {
            $query->whereExists(fn (Builder $g) => $g->from('guardian_links as g')->whereColumn('g.guardian_user_id', 'u.id')->whereNull('g.verified_at'));
        }

        // Cada palabra puede estar en el nombre, el apellido, el correo o el código; a una familia también se la busca por su hijo
        foreach (array_slice(array_filter(explode(' ', $text), fn (string $word): bool => $word !== ''), 0, 6) as $word) {
            $like = '%'.addcslashes($word, '%_\\').'%';
            $query->where(fn (Builder $w) => $w->whereLike('u.first_name', $like)->orWhereLike('u.last_name', $like)
                ->orWhereLike('u.email', $like)->orWhereLike('p.student_code', $like)
                ->when($role === Role::Parent, fn (Builder $f) => $f->orWhereExists(fn (Builder $g) => $g->from('guardian_links as g')->join('users as s', 's.id', '=', 'g.student_user_id')
                    ->whereColumn('g.guardian_user_id', 'u.id')->where(fn (Builder $n) => $n->whereLike('s.first_name', $like)->orWhereLike('s.last_name', $like)))));
        }

        return $query->orderBy('u.last_name')->orderBy('u.first_name')->orderBy('u.id')->paginate(25);
    }

    public function find(string $id): ?stdClass
    {
        return $this->query()->where('u.id', $id)->first();
    }

    private function query(): Builder
    {
        return DB::table('users as u')
            ->join('learner_profiles as p', 'p.user_id', '=', 'u.id')
            ->join('user_roles as x', 'x.user_id', '=', 'u.id')
            ->join('roles as r', 'r.id', '=', 'x.role_id')
            ->leftJoin('consents as c', fn ($join) => $join->on('c.subject_user_id', '=', 'u.id')->where('c.purpose', 'MINOR_PROCESSING')->whereNull('c.revoked_at'))
            ->select(['u.id', 'u.first_name', 'u.last_name', 'u.email', 'u.status', 'u.last_login_at', 'p.birth_date', 'p.student_code', 'r.base_role', 'r.id as role_id', 'r.name as role_name', 'c.guardian_name', 'c.guardian_relationship', 'c.guardian_document'])
            ->selectRaw('app.needs_authorization(u.id) as needs_authorization');
    }
}
