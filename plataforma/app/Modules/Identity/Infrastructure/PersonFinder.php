<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Modules\Identity\Domain\Person;
use App\Modules\Identity\Domain\Role;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/** Busca con permiso de servidor, siempre dentro de la institución de la petición. */
final readonly class PersonFinder
{
    public function __construct(private TenantContext $context) {}

    public function byId(string $id): ?Person
    {
        return $this->find('u.id = ?', $id);
    }

    /** Con arroba es un correo; sin ella, el código del alumno. */
    public function byIdentifier(string $identifier): ?Person
    {
        return $this->find(str_contains($identifier, '@') ? 'u.email = ?' : 'p.student_code = ?', self::normalize($identifier));
    }

    /** Tal como se busca. El límite de intentos cuenta con esto mismo: si no, «eſt-1» y «EST-1» tendrían cada uno su cuenta. */
    public static function normalize(string $identifier): string
    {
        return str_contains($identifier, '@') ? mb_strtolower($identifier) : mb_strtoupper($identifier);
    }

    /** @return list<string|null> lo que otros pueden saber de alguien, y por eso no sirve de contraseña */
    public function known(Person $person): array
    {
        $code = $this->context->elevate(fn (): mixed => DB::table('learner_profiles')->where('user_id', $person->id)->value('student_code'));

        return [is_string($code) ? $code : null, $person->email, $person->firstName.$person->lastName];
    }

    private function find(string $condition, string $value): ?Person
    {
        /** @var object{id: string, first_name: string, last_name: string, email: string|null, status: string, password_hash: string|null, password_changed_at: string|null, needs_authorization: bool, two_factor_secret_enc: string|null, roles: string|null}|null $row */
        $row = $this->context->elevate(fn () => DB::selectOne(
            "select u.id, u.first_name, u.last_name, u.email, u.status, c.password_hash, c.password_changed_at, c.two_factor_secret_enc,
                    app.needs_authorization(u.id) as needs_authorization,
                    -- El del personal primero: con él empieza quien tiene dos
                    (select jsonb_agg(jsonb_build_object('role', r.base_role, 'name', r.name, 'permissions', case when r.restricted then
                              (select coalesce(jsonb_agg(rp.permission_code), '[]') from role_permissions rp where rp.tenant_id = r.tenant_id and rp.role_id = r.id) end)
                              order by array_position(array['COORDINATOR','TEACHER','STUDENT','PARENT'], r.base_role::text))
                       from user_roles x join roles r on r.tenant_id = x.tenant_id and r.id = x.role_id
                      where x.tenant_id = u.tenant_id and x.user_id = u.id) as roles
               from users u
               join learner_profiles p on p.tenant_id = u.tenant_id and p.user_id = u.id
               left join user_credentials c on c.tenant_id = u.tenant_id and c.user_id = u.id
              where $condition",
            [$value],
        ));

        // Sin ningún rol no hay cuenta que abrir
        if ($row?->roles === null) {
            return null;
        }
        /** @var non-empty-list<array{role: string, name: string, permissions: list<string>|null}> $given */
        $given = json_decode($row->roles, true, flags: JSON_THROW_ON_ERROR);
        $roles = array_map(fn (array $r): array => [...$r, 'role' => Role::from($r['role'])], $given);

        return new Person(
            $row->id, $row->first_name, $row->last_name, $row->email, $roles[0]['role'], $row->status,
            $row->password_hash, hash('sha256', $row->id.'|'.$row->password_changed_at.$row->two_factor_secret_enc), $row->needs_authorization, $row->two_factor_secret_enc,
            $roles[0]['name'], $roles[0]['permissions'], in_array(config('auth.without_phone'), ['todas', $row->id], true), $roles,
        );
    }
}
