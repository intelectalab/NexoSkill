<?php

namespace App\Shared\Tenancy;

use Illuminate\Database\Connection;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\DB;

/**
 * Contexto de tenant de la ejecución actual. Tiene tres estados:
 *  - tenant: las consultas quedan acotadas a ese tenant;
 *  - sistema: sin acotar (consola, migraciones, aprovisionamiento);
 *  - ninguno: no se ve ningún dato de tenant (deny-by-default).
 *
 * El estado se replica en la sesión de PostgreSQL para que las políticas RLS
 * apliquen el mismo criterio que el scope de Eloquent.
 *
 * Ampliado para este proyecto: además de la institución replica la persona y su rol
 * (app.user_id, app.user_role), que usan las políticas app.rls_*. Sin persona ni rol,
 * las tablas nuevas no muestran nada propio de un alumno ni permiten escribir.
 */
class TenantContext
{
    private ?string $tenantId = null;

    private bool $system = false;

    private const ROLES = ['STUDENT', 'TEACHER', 'COORDINATOR', 'PARENT', 'SYSTEM'];

    private ?string $userId = null;

    private ?string $role = null;

    public function tenantId(): ?string
    {
        return $this->tenantId;
    }

    public function hasTenant(): bool
    {
        return $this->tenantId !== null;
    }

    public function isSystem(): bool
    {
        return $this->system;
    }

    public function setTenant(string $tenantId): void
    {
        $this->apply($tenantId, false);
    }

    public function setSystem(): void
    {
        $this->apply(null, true);
    }

    public function clear(): void
    {
        $this->apply(null, false);
    }

    /**
     * Persona y rol con los que se evalúan las políticas. Lo llama el middleware,
     * después de autenticar: nunca con datos que envíe el navegador.
     */
    public function setActor(string $userId, string $role): void
    {
        if (! in_array($role, self::ROLES, true) || $role === 'SYSTEM') {
            throw new \InvalidArgumentException("Rol no válido: {$role}");
        }
        if ($this->tenantId === null) {
            throw new \LogicException('Primero se fija la institución con setTenant().');
        }

        $this->applyActor($userId, $role);
    }

    /**
     * Eleva a SYSTEM dentro de la institución actual, p. ej. para leer la clave al calificar.
     */
    public function elevate(callable $callback): mixed
    {
        if ($this->tenantId === null) {
            throw new \LogicException('elevate() requiere una institución.');
        }
        [$userId, $role] = [$this->userId, $this->role];
        $this->applyActor($userId, 'SYSTEM');

        try {
            return $callback();
        } finally {
            $this->applyActor($userId, $role);
        }
    }

    public function runAsSystem(callable $callback): mixed
    {
        return $this->runWith(null, true, $callback);
    }

    public function runForTenant(string $tenantId, callable $callback): mixed
    {
        return $this->runWith($tenantId, false, $callback);
    }

    /**
     * @return array{0: ?string, 1: bool, 2: ?string, 3: ?string}
     */
    public function snapshot(): array
    {
        return [$this->tenantId, $this->system, $this->userId, $this->role];
    }

    /**
     * @param  array{0: ?string, 1: bool, 2?: ?string, 3?: ?string}  $snapshot
     */
    public function restore(array $snapshot): void
    {
        $this->apply($snapshot[0], $snapshot[1]);
        $this->applyActor($snapshot[2] ?? null, $snapshot[3] ?? null);
    }

    /**
     * Replica el estado en una conexión (se invoca al establecerla).
     */
    public function syncConnection(Connection $connection): void
    {
        if ($connection->getDriverName() !== 'pgsql') {
            return;
        }

        $connection->statement(
            "select set_config('app.tenant_id', ?, false), set_config('app.bypass_rls', ?, false),
                    set_config('app.user_id', ?, false), set_config('app.user_role', ?, false)",
            [$this->tenantId ?? '', $this->system ? 'on' : 'off', $this->userId ?? '', $this->role ?? '']
        );
    }

    private function runWith(?string $tenantId, bool $system, callable $callback): mixed
    {
        $previous = $this->snapshot();
        $this->apply($tenantId, $system);

        try {
            return $callback();
        } finally {
            $this->restore($previous);
        }
    }

    private function apply(?string $tenantId, bool $system): void
    {
        $this->tenantId = $tenantId;
        $this->system = $system;
        // Cambiar de institución siempre olvida a la persona anterior.
        $this->userId = null;
        $this->role = null;

        if ($tenantId !== null) {
            Context::add('tenant_id', $tenantId);
        } else {
            Context::forget('tenant_id');
        }

        $this->syncOpenConnections();
    }

    private function applyActor(?string $userId, ?string $role): void
    {
        $this->userId = $userId;
        $this->role = $role;
        $this->syncOpenConnections();
    }

    private function syncOpenConnections(): void
    {
        // Solo conexiones ya abiertas; las demás se sincronizan al establecerse.
        foreach (DB::getConnections() as $connection) {
            if ($connection->getRawPdo() instanceof \PDO) {
                $this->syncConnection($connection);
            }
        }
    }
}
