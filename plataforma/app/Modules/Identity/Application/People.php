<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Domain\Guardian;
use App\Modules\Identity\Domain\NewPerson;
use App\Modules\Identity\Domain\Role;
use App\Modules\Identity\Infrastructure\AccessTokens;
use App\Modules\Identity\Infrastructure\AuditLog;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use App\Shared\Money\Country;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Alta y cambios de personas. Corre como administrador de la institución; la base rechaza a los demás. */
final readonly class People
{
    private const string DOCUMENT_VERSION = '2026-12';

    public function __construct(
        private AccessTokens $tokens,
        private PersonAccess $access,
        private AuditLog $audit,
        private TenantContext $context,
    ) {}

    /**
     * Crea a todas o a ninguna. Quien tiene correo recibe su invitación; quien no, una clave temporal.
     *
     * @param  list<NewPerson>  $people
     * @param  string|null  $roleId  un rol de la institución, de ese mismo tipo; sin él, el de fábrica
     * @param  string  $action  cómo queda en la auditoría
     * @return array{ids: list<string>, keys: array<string, string>} claves temporales, por persona
     */
    public function create(array $people, Role $role, ?string $roleId = null, string $action = 'person.created'): array
    {
        if ($people === []) {
            return ['ids' => [], 'keys' => []];
        }

        $byId = [];
        foreach ($people as $person) {
            $byId[(string) Str::uuid7()] = $person;
        }

        return DB::transaction(function () use ($byId, $role, $roleId, $action): array {
            $tenant = $this->context->tenantId();
            // Uno escrito sin su país es del país de la institución
            $country = array_any($byId, fn (NewPerson $p): bool => $p->phone !== null) ? LocalMoney::country() : 'PE';
            $roleId ??= DB::table('roles')->where('base_role', $role->value)->where('is_system', true)->value('id');

            foreach (array_chunk($byId, 500, true) as $chunk) {
                DB::table('users')->insert(array_map(fn (string $id, NewPerson $p): array => [
                    'id' => $id, 'tenant_id' => $tenant, 'first_name' => $p->firstName, 'last_name' => $p->lastName, 'email' => $p->email, 'status' => 'INVITED',
                    'phone' => $p->phone, 'phone_full' => Country::kept($p->phone, $p->phoneCountry, $country), 'document_type' => $p->documentType, 'document_number' => $p->documentNumber,
                ], array_keys($chunk), $chunk));
                DB::table('user_roles')->insert(array_map(fn (string $id): array => ['tenant_id' => $tenant, 'user_id' => $id, 'role_id' => $roleId], array_keys($chunk)));
            }

            $this->saveLearnerData(array_map(fn (NewPerson $p): array => ['birth_date' => $p->birthDate, 'code' => $p->code], $byId));
            $this->authorize(array_filter(array_map(fn (NewPerson $p): ?Guardian => $p->guardian, $byId)));

            $withoutEmail = array_keys(array_filter($byId, fn (NewPerson $p): bool => $p->email === null));
            $keys = $this->tokens->keys($withoutEmail, AccessTokens::INVITATION);
            $this->invite(array_keys($byId));
            $this->audit->record($action, array_keys($byId), ['role' => $role->value]);

            return ['ids' => array_keys($byId), 'keys' => $keys];
        });
    }

    /** @param array<string, string|null> $data */
    public function update(string $id, Role $role, array $data): void
    {
        DB::transaction(function () use ($id, $role, $data): void {
            $before = DB::table('users')->where('id', $id)->lockForUpdate()->sole(['email', 'status', 'phone', 'phone_full']);
            $full = $data['phone'] === null ? null : Country::kept($data['phone'], $data['phone_country'] ?? null, LocalMoney::country(), $before->phone, $before->phone_full);
            DB::table('users')->where('id', $id)->update(['first_name' => $data['first_name'], 'last_name' => $data['last_name'], 'email' => $data['email'],
                'phone' => $data['phone'], 'phone_full' => $full, 'document_type' => $data['document_type'], 'document_number' => $data['document_number']]);

            if ($role === Role::Student) {
                $this->saveLearnerData([$id => ['birth_date' => $data['birth_date'], 'code' => $data['code']]]);
            }

            if ($before->email !== $data['email']) {
                // El enlace que se mandó al correo anterior ya no debe abrir esta cuenta
                $this->tokens->revokeAll($id);
                $this->invite([$id]);
            }

            $this->audit->record('person.updated', [$id]);
        });
    }

    /** Si a cada alumno se le exige su fecha de nacimiento: lo decide la institución, o su tipo. */
    public function asksBirthDate(): bool
    {
        return (bool) DB::scalar('select app.asks_birth_date()');
    }

    public function suspend(string $id): void
    {
        DB::transaction(function () use ($id): void {
            if (DB::table('users')->where('id', $id)->whereIn('status', ['ACTIVE', 'INVITED'])->update(['status' => 'SUSPENDED']) === 1) {
                $this->tokens->revokeAll($id);
                $this->audit->record('person.suspended', [$id]);
            }
        });
    }

    public function reactivate(string $id): void
    {
        DB::transaction(function () use ($id): void {
            // Quien nunca eligió contraseña vuelve a estar invitado
            $hasPassword = $this->context->elevate(fn (): bool => DB::table('user_credentials')->where('user_id', $id)->whereNotNull('password_hash')->exists());

            if (DB::table('users')->where('id', $id)->where('status', 'SUSPENDED')->update(['status' => $hasPassword ? 'ACTIVE' : 'INVITED']) === 1) {
                $this->audit->record('person.reactivated', [$id]);
            }
        });
    }

    /** Manda otro enlace o, a quien no tiene correo, devuelve otra clave temporal. */
    public function renewAccess(string $id): ?string
    {
        return DB::transaction(function () use ($id): ?string {
            $person = DB::table('users')->where('id', $id)->lockForUpdate()->sole(['first_name', 'email', 'status']);
            $purpose = $person->status === 'INVITED' ? AccessTokens::INVITATION : AccessTokens::RESET;
            $key = null;

            if ($person->email === null) {
                $key = $this->access->newKey($id, $purpose);
            } else {
                $this->access->sendLinks([$id => ['name' => $person->first_name, 'email' => $person->email]], $purpose);
            }

            $this->audit->record('person.access_renewed', [$id]);

            return $key;
        });
    }

    /**
     * Perdió el teléfono: vincula otro al ingresar. También elige otra contraseña, con un enlace a su correo:
     * si no, quien ya la supiera podría vincular el suyo.
     */
    public function forgetPhone(string $id): void
    {
        DB::transaction(function () use ($id): void {
            $person = DB::table('users')->where('id', $id)->lockForUpdate()->sole(['first_name', 'email']);
            $this->tokens->revokeAll($id);
            $this->context->elevate(fn () => DB::table('user_credentials')->where('user_id', $id)
                ->update(['two_factor_secret_enc' => null, 'two_factor_confirmed_at' => null, 'password_hash' => null, 'password_changed_at' => now()]));
            $this->access->sendLinks([$id => ['name' => $person->first_name, 'email' => $person->email]], AccessTokens::RESET);
            $this->audit->record('person.phone_forgotten', [$id]);
        });
    }

    public function registerAuthorization(string $id, Guardian $guardian): void
    {
        DB::transaction(function () use ($id, $guardian): void {
            $this->revokeConsent($id);
            $this->authorize([$id => $guardian]);
            // Su invitación estaba en espera
            $this->invite([$id]);
            $this->audit->record('person.authorized', [$id], ['relationship' => $guardian->relationship]);
        });
    }

    public function withdrawAuthorization(string $id): void
    {
        DB::transaction(function () use ($id): void {
            if ($this->revokeConsent($id) > 0) {
                $this->audit->record('person.authorization_withdrawn', [$id]);
            }
        });
    }

    /**
     * Solo a quien puede usarla: con correo, sin cuenta activa y, si es menor, con su autorización.
     *
     * @param  list<string>  $ids
     */
    private function invite(array $ids): void
    {
        $people = [];
        foreach (array_chunk($ids, 1000) as $chunk) {
            foreach (DB::table('users')->whereIn('id', $chunk)->where('status', 'INVITED')->whereNotNull('email')
                ->whereRaw('not app.needs_authorization(id)')->get(['id', 'first_name', 'email']) as $row) {
                $people[$row->id] = ['name' => $row->first_name, 'email' => $row->email];
            }
        }

        if ($people !== []) {
            $this->access->sendLinks($people, AccessTokens::INVITATION);
        }
    }

    /** @param array<string, array{birth_date: string|null, code: string|null}> $data */
    private function saveLearnerData(array $data): void
    {
        $rows = array_map(fn (string $id, array $row): array => ['id' => $id, ...$row], array_keys($data), $data);

        DB::update('update learner_profiles p set birth_date = v.birth_date, student_code = v.code
            from jsonb_to_recordset(?::jsonb) as v(id uuid, birth_date date, code text) where p.tenant_id = app.tenant_id() and p.user_id = v.id',
            [json_encode($rows, JSON_THROW_ON_ERROR)]);
    }

    /** @param array<string, Guardian> $guardians */
    private function authorize(array $guardians): void
    {
        foreach (array_chunk($guardians, 500, true) as $chunk) {
            DB::table('consents')->insert(array_map(fn (string $id, Guardian $g): array => [
                'tenant_id' => $this->context->tenantId(), 'subject_user_id' => $id, 'granted_by_user_id' => $this->context->userId(),
                'purpose' => 'MINOR_PROCESSING', 'document_version' => self::DOCUMENT_VERSION, 'verification_method' => 'INSTITUTION_SIGNED',
                'guardian_name' => $g->name, 'guardian_relationship' => $g->relationship, 'guardian_document' => $g->document,
                'ip_address' => request()->ip(),
            ], array_keys($chunk), $chunk));
        }
    }

    private function revokeConsent(string $id): int
    {
        return DB::table('consents')->where('subject_user_id', $id)->where('purpose', 'MINOR_PROCESSING')->whereNull('revoked_at')->update(['revoked_at' => now()]);
    }
}
