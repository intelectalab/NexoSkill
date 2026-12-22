<?php

declare(strict_types=1);

namespace App\Shared\Tenancy;

use Closure;
use Illuminate\Database\Connection;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use LogicException;
use PDO;

/**
 * Institución, persona y rol de lo que se está ejecutando. Se copian a la sesión de PostgreSQL,
 * que decide con ellos qué filas existen. Sin institución no se ve ningún dato.
 *
 * No hay un modo sin restricción: lo que recorre instituciones usa la conexión pgsql_platform.
 */
final class TenantContext
{
    public const string CONNECTION = 'pgsql';

    private const string TRANSACTION_ABORTED = '25P02';

    private const array ROLES = ['STUDENT', 'TEACHER', 'COORDINATOR', 'PARENT'];

    private ?string $tenantId = null;

    private ?string $userId = null;

    private ?string $role = null;

    public function tenantId(): ?string
    {
        return $this->tenantId;
    }

    /** Quien está haciendo la petición. */
    public function userId(): ?string
    {
        return $this->userId;
    }

    public function role(): ?string
    {
        return $this->role;
    }

    /** Cambiar de institución siempre olvida a la persona anterior. */
    public function setTenant(string $tenantId): void
    {
        $this->apply($tenantId, null, null);
    }

    /** Lo llama el servidor después de autenticar: nunca con datos que envíe el navegador. */
    public function setActor(string $userId, string $role): void
    {
        if (! in_array($role, self::ROLES, true)) {
            throw new InvalidArgumentException("Rol no válido: $role");
        }

        $this->apply($this->requireTenant(), $userId, $role);
    }

    public function clear(): void
    {
        $this->apply(null, null, null);
    }

    /**
     * Permiso de servidor dentro de la institución actual, por ejemplo para leer la clave al calificar.
     *
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    public function elevate(Closure $callback): mixed
    {
        return $this->during($this->requireTenant(), $this->userId, 'SYSTEM', $callback);
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    public function runForTenant(string $tenantId, Closure $callback): mixed
    {
        return $this->during($tenantId, null, null, $callback);
    }

    /** Se llama al abrir la conexión, al cambiar el contexto y tras un ROLLBACK, que también lo revierte en la base. */
    public function sync(Connection $connection): void
    {
        try {
            $connection->select(
                "select set_config('app.tenant_id', ?, false), set_config('app.user_id', ?, false), set_config('app.user_role', ?, false)",
                [$this->tenantId ?? '', $this->userId ?? '', $this->role ?? ''],
            );
        } catch (QueryException $e) {
            // Transacción fallida: la base rechaza todo hasta el ROLLBACK, y entonces se sincroniza de nuevo.
            if ($e->getCode() !== self::TRANSACTION_ABORTED) {
                throw $e;
            }
        }
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    private function during(string $tenantId, ?string $userId, ?string $role, Closure $callback): mixed
    {
        $previous = [$this->tenantId, $this->userId, $this->role];
        $this->apply($tenantId, $userId, $role);

        try {
            return $callback();
        } finally {
            $this->apply(...$previous);
        }
    }

    private function requireTenant(): string
    {
        return $this->tenantId ?? throw new LogicException('Primero se fija la institución.');
    }

    private function apply(?string $tenantId, ?string $userId, ?string $role): void
    {
        [$this->tenantId, $this->userId, $this->role] = [$tenantId, $userId, $role];

        // Para que cada línea del registro diga de qué institución es.
        $tenantId === null ? Context::forget('tenant_id') : Context::add('tenant_id', $tenantId);

        $connection = DB::getConnections()[self::CONNECTION] ?? null;

        // Si todavía no se abrió, se sincroniza al abrirse.
        if ($connection instanceof Connection && $connection->getRawPdo() instanceof PDO) {
            $this->sync($connection);
        }
    }
}
