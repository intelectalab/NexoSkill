<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Modules\Identity\Application\Contracts\OutsideStudents;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class AddOutsideStudent implements OutsideStudents
{
    public function __construct(private TenantContext $context) {}

    public function add(string $firstName, string $lastName): string
    {
        $id = (string) Str::uuid7();
        $this->context->elevate(function () use ($id, $firstName, $lastName): void {
            $tenant = $this->context->tenantId();
            DB::table('users')->insert(['id' => $id, 'tenant_id' => $tenant, 'first_name' => $firstName, 'last_name' => $lastName, 'email' => null, 'status' => 'ACTIVE']);
            DB::table('user_roles')->insert(['tenant_id' => $tenant, 'user_id' => $id, 'role_id' => DB::table('roles')->where('base_role', 'STUDENT')->where('is_system', true)->value('id')]);
        });

        return $id;
    }
}
