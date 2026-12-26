<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Application\Contracts\AccountOpener;
use App\Modules\Identity\Domain\Role;
use App\Modules\Identity\Infrastructure\AccessTokens;
use App\Modules\Identity\Infrastructure\AuditLog;
use App\Shared\Security\WeakPassword;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final readonly class OpenFirstAccount implements AccountOpener
{
    public function __construct(private TenantContext $context, private AccessTokens $tokens, private AuditLog $audit) {}

    public function open(string $tenantId, array $data, string $role, string $password): string
    {
        $this->check($data, $role, $password);
        $hash = Hash::make($password);

        return $this->context->runForTenant($tenantId, fn (): string => $this->context->elevate(fn (): string => DB::transaction(function () use ($tenantId, $data, $role, $hash): string {
            $id = (string) Str::uuid7();
            DB::table('users')->insert(['id' => $id, 'tenant_id' => $tenantId, 'first_name' => $data['first_name'], 'last_name' => $data['last_name'], 'email' => $data['email'], 'status' => 'ACTIVE']);
            DB::table('user_roles')->insert(['tenant_id' => $tenantId, 'user_id' => $id, 'role_id' => DB::table('roles')->where('base_role', $role)->where('is_system', true)->value('id')]);
            DB::table('user_credentials')->insert(['tenant_id' => $tenantId, 'user_id' => $id, 'password_hash' => $hash, 'password_changed_at' => now()]);
            $this->audit->record('person.activated', [$id], actor: $id);

            return $this->tokens->links([$id], AccessTokens::ENTRY)[$id];
        })));
    }

    public function check(array $data, string $role, string $password): void
    {
        $min = Role::from($role)->minPasswordLength();
        if (mb_strlen($password) < $min || mb_strlen($password) > 255) {
            throw ValidationException::withMessages(['password' => "Usa $min letras o números como mínimo."]);
        }
        if (WeakPassword::is($password, [$data['email'], $data['first_name'].$data['last_name']])) {
            throw ValidationException::withMessages(['password' => 'Esa contraseña es muy fácil de adivinar. Elige otra.']);
        }
    }
}
