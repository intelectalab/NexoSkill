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
        /** @var object{id: string, first_name: string, last_name: string, email: string|null, base_role: string, status: string, password_hash: string|null, password_changed_at: string|null, needs_authorization: bool, two_factor_secret_enc: string|null, role_name: string, restricted: bool, permissions: string}|null $row */
        $row = $this->context->elevate(fn () => DB::selectOne(
            "select u.id, u.first_name, u.last_name, u.email, r.base_role, u.status, c.password_hash, c.password_changed_at, c.two_factor_secret_enc,
                    app.needs_authorization(u.id) as needs_authorization, r.name as role_name, r.restricted,
                    (select coalesce(jsonb_agg(rp.permission_code), '[]') from role_permissions rp where rp.tenant_id = r.tenant_id and rp.role_id = r.id) as permissions
               from users u
               join learner_profiles p on p.tenant_id = u.tenant_id and p.user_id = u.id
               join user_roles x on x.tenant_id = u.tenant_id and x.user_id = u.id
               join roles r on r.tenant_id = x.tenant_id and r.id = x.role_id
               left join user_credentials c on c.tenant_id = u.tenant_id and c.user_id = u.id
              where $condition",
            [$value],
        ));

        if ($row === null) {
            return null;
        }
        /** @var list<string> $permissions */
        $permissions = json_decode($row->permissions, true, flags: JSON_THROW_ON_ERROR);

        return new Person(
            $row->id, $row->first_name, $row->last_name, $row->email, Role::from($row->base_role), $row->status,
            $row->password_hash, hash('sha256', $row->id.'|'.$row->password_changed_at.$row->two_factor_secret_enc), $row->needs_authorization, $row->two_factor_secret_enc,
            $row->role_name, $row->restricted ? $permissions : null, in_array(config('auth.without_phone'), ['todas', $row->id], true),
        );
    }
}
