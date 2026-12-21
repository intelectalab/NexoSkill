<?php

namespace App\Shared\Tenancy;

use Illuminate\Database\Connection;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\DB;

/**
 * Contexto de la ejecución actual: institución, persona y rol. Sin institución
 * no se ve ningún dato (deny-by-default). No hay un modo sin restricción: lo que
 * recorre instituciones usa la conexión pgsql_platform.
 *
 * El estado se replica en la sesión de PostgreSQL para que las políticas RLS
 * apliquen el mismo criterio que el scope de Eloquent.
 *
 * Sin persona ni rol, las tablas no muestran nada propio de un alumno ni permiten escribir.
 */
class TenantContext
{
    private ?string $tenantId = null;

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

    public function setTenant(string $tenantId): void
    {
        $this->apply($tenantId);
    }

    public function clear(): void
    {
        $this->apply(null);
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

    public function runForTenant(string $tenantId, callable $callback): mixed
    {
        $previous = $this->snapshot();
        $this->apply($tenantId);

        try {
            return $callback();
        } finally {
            $this->restore($previous);
        }
    }

    /**
     * @return array{0: ?string, 1: ?string, 2: ?string}
     */
    public function snapshot(): array
    {
        return [$this->tenantId, $this->userId, $this->role];
    }

    /**
     * @param  array{0: ?string, 1: ?string, 2: ?string}  $snapshot
     */
    public function restore(array $snapshot): void
    {
        $this->apply($snapshot[0]);
        $this->applyActor($snapshot[1], $snapshot[2]);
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
            "select set_config('app.tenant_id', ?, false), set_config('app.user_id', ?, false), set_config('app.user_role', ?, false)",
            [$this->tenantId ?? '', $this->userId ?? '', $this->role ?? '']
        );
    }

    private function apply(?string $tenantId): void
    {
        $this->tenantId = $tenantId;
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
