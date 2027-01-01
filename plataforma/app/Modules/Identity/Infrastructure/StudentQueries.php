<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Corre con permiso de servidor: un docente no puede leer los roles en la base, y los necesita
 * para encontrar a los alumnos que matricula. Solo devuelve nombres, correos y códigos.
 */
final readonly class StudentQueries implements StudentDirectory
{
    public function __construct(private TenantContext $context) {}

    public function findStudents(array $identifiers): array
    {
        return $this->context->elevate(function () use ($identifiers): array {
            $result = array_fill_keys($identifiers, null);
            $emails = $codes = [];

            foreach ($identifiers as $identifier) {
                $clean = trim($identifier);
                str_contains($clean, '@') ? $emails[mb_strtolower($clean)][] = $identifier : $codes[mb_strtoupper($clean)][] = $identifier;
            }

            foreach (array_chunk(array_keys($emails), 1000) as $chunk) {
                foreach ($this->people('STUDENT')->whereIn('u.email', $chunk)->get(['u.id', 'u.email']) as $row) {
                    foreach ($emails[$row->email] as $identifier) {
                        $result[$identifier] = $row->id;
                    }
                }
            }
            foreach (array_chunk(array_map(strval(...), array_keys($codes)), 1000) as $chunk) {
                foreach ($this->people('STUDENT')->whereIn('p.student_code', $chunk)->get(['u.id', 'p.student_code']) as $row) {
                    foreach ($codes[$row->student_code] as $identifier) {
                        $result[$identifier] = $row->id;
                    }
                }
            }

            return $result;
        });
    }

    public function only(array $ids, string $role = 'STUDENT'): array
    {
        return $this->context->elevate(function () use ($ids, $role): array {
            $valid = array_values(array_filter($ids, fn (string $id): bool => Str::isUuid($id)));
            $found = [];
            foreach (array_chunk($valid, 1000) as $chunk) {
                array_push($found, ...$this->people($role)->whereIn('u.id', $chunk)->pluck('u.id')->all());
            }

            return array_values(array_unique($found));
        });
    }

    public function describe(array $ids): array
    {
        return $this->context->elevate(function () use ($ids): array {
            $result = [];
            foreach (array_chunk($ids, 1000) as $chunk) {
                foreach (DB::table('users as u')->join('learner_profiles as p', 'p.user_id', '=', 'u.id')->whereIn('u.id', $chunk)
                    ->get(['u.id', 'u.first_name', 'u.last_name', 'u.email', 'p.student_code']) as $row) {
                    $result[$row->id] = ['first_name' => $row->first_name, 'last_name' => $row->last_name, 'email' => $row->email, 'code' => $row->student_code];
                }
            }

            return $result;
        });
    }

    public function search(string $text, string $role = 'STUDENT', int $limit = 20): array
    {
        return $this->context->elevate(function () use ($text, $role, $limit): array {
            /** @var list<array{id: string, first_name: string, last_name: string, email: string|null, code: string|null}> */
            return $this->found($text, $role)->orderBy('u.last_name')->orderBy('u.first_name')->limit($limit)
                ->get(['u.id', 'u.first_name', 'u.last_name', 'u.email', 'p.student_code as code'])
                ->map(fn (object $row): array => (array) $row)->values()->all();
        });
    }

    public function countFound(string $text, string $role = 'STUDENT'): int
    {
        return $this->context->elevate(fn (): int => $this->found($text, $role)->count());
    }

    private function found(string $text, string $role): Builder
    {
        $query = $this->people($role)->where('u.status', '<>', 'SUSPENDED');
        foreach (array_slice(array_filter(explode(' ', $text), fn (string $w): bool => $w !== ''), 0, 6) as $word) {
            $like = '%'.addcslashes($word, '%_\\').'%';
            $query->where(fn (Builder $w) => $w->whereLike('u.first_name', $like)->orWhereLike('u.last_name', $like)
                ->orWhereLike('u.email', $like)->orWhereLike('p.student_code', $like));
        }

        return $query;
    }

    public function named(Builder $query, string $column, string $text): Builder
    {
        return $query->whereExists(function (Builder $p) use ($column, $text): void {
            $p->from('users as named')->join('learner_profiles as named_p', 'named_p.user_id', '=', 'named.id')->whereColumn('named.id', $column);
            foreach (array_slice(array_filter(explode(' ', $text), fn (string $w): bool => $w !== ''), 0, 6) as $word) {
                $p->whereAny(['named.first_name', 'named.last_name', 'named.email', 'named_p.student_code', 'named.document_number'], 'ilike', '%'.addcslashes($word, '%_\\').'%');
            }
        });
    }

    public function nameSql(string $column): string
    {
        return "(select lower(sorted.first_name || ' ' || sorted.last_name) from users sorted where sorted.id = $column)";
    }

    public function withRole(string $role): array
    {
        /** @var list<string> */
        return $this->context->elevate(fn (): array => $this->people($role)->where('u.status', '<>', 'SUSPENDED')->pluck('u.id')->all());
    }

    public function administratorsWho(string $permission): array
    {
        /** @var list<string> */
        return $this->context->elevate(fn (): array => $this->people('COORDINATOR')->where('u.status', '<>', 'SUSPENDED')
            ->whereRaw('(not r.restricted or exists (select 1 from role_permissions rp where rp.tenant_id = r.tenant_id and rp.role_id = r.id and rp.permission_code = ?))', [$permission])->pluck('u.id')->all());
    }

    public function reachable(array $ids): array
    {
        return $this->context->elevate(function () use ($ids): array {
            $found = [];
            foreach (array_chunk($ids, 1000) as $chunk) {
                foreach (DB::table('users')->whereIn('id', $chunk)->where('status', 'ACTIVE')->whereNotNull('email')->whereRaw('not app.needs_authorization(id)')->get(['id', 'first_name', 'email']) as $row) {
                    $found[$row->id] = ['name' => $row->first_name, 'email' => $row->email];
                }
            }

            return $found;
        });
    }

    public function lastSeen(array $ids): array
    {
        return $this->context->elevate(function () use ($ids): array {
            $seen = [];
            foreach (array_chunk($ids, 1000) as $chunk) {
                $seen += DB::table('users')->whereIn('id', $chunk)->selectRaw('id, greatest(last_seen_at, last_login_at) as seen')->pluck('seen', 'id')->all();
            }

            /** @var array<string, string|null> */
            return $seen;
        });
    }

    public function age(string $id): ?int
    {
        $born = DB::table('learner_profiles')->where('user_id', $id)->value('birth_date');

        return $born === null ? null : (int) Carbon::parse((string) $born)->diffInYears(now());
    }

    public function invited(): int
    {
        return $this->context->elevate(fn (): int => DB::table('users')->where('status', 'INVITED')->whereNotNull('email')->count());
    }

    public function visits(array $ids, int $days): array
    {
        return $this->context->elevate(function () use ($ids, $days): array {
            $since = now()->setTimezone((string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima'))->subDays($days - 1)->toDateString();
            $cells = [];
            foreach (array_chunk($ids, 1000) as $chunk) {
                $rows = DB::table('visit_hours')->whereIn('user_id', $chunk)->where('visited_on', '>=', $since)
                    ->selectRaw('extract(isodow from visited_on)::int as weekday, case when hour between 7 and 22 then (hour - 7) / 2 else -1 end as slot, count(distinct (user_id, visited_on)) as visits')
                    ->groupByRaw('1, 2')->get();
                foreach ($rows as $r) {
                    $cells["$r->weekday|$r->slot"] = ['weekday' => (int) $r->weekday, 'slot' => (int) $r->slot, 'visits' => ($cells["$r->weekday|$r->slot"]['visits'] ?? 0) + (int) $r->visits];
                }
            }

            return array_values($cells);
        });
    }

    private function people(string $role): Builder
    {
        return DB::table('users as u')
            ->join('learner_profiles as p', 'p.user_id', '=', 'u.id')
            ->join('user_roles as x', 'x.user_id', '=', 'u.id')
            ->join('roles as r', fn ($j) => $j->on('r.id', '=', 'x.role_id')->where('r.base_role', $role));
    }
}
