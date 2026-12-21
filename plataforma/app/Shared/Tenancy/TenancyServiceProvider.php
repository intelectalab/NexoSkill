<?php

declare(strict_types=1);

namespace App\Shared\Tenancy;

use Illuminate\Database\Connection;
use Illuminate\Database\Events\ConnectionEstablished;
use Illuminate\Database\Events\MigrationsEnded;
use Illuminate\Database\Events\TransactionRolledBack;
use Illuminate\Queue\Events\JobExceptionOccurred;
use Illuminate\Queue\Events\JobProcessed;
use Illuminate\Queue\Events\JobProcessing;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\File;
use Illuminate\Support\ServiceProvider;

final class TenancyServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(TenantContext::class);
    }

    public function boot(TenantContext $context): void
    {
        Event::listen(ConnectionEstablished::class, function (ConnectionEstablished $event) use ($context): void {
            if ($event->connectionName === TenantContext::CONNECTION) {
                self::rejectPrivilegedRole($event->connection);
                $context->sync($event->connection);
            }
        });

        Event::listen(TransactionRolledBack::class, function (TransactionRolledBack $event) use ($context): void {
            if ($event->connectionName === TenantContext::CONNECTION) {
                $context->sync($event->connection);
            }
        });

        // Un proceso de colas atiende a muchas instituciones: ninguna tarea hereda la de la anterior.
        // Las que corren dentro de una petición (sync) conservan la de esa petición.
        Event::listen([JobProcessing::class, JobProcessed::class, JobExceptionOccurred::class],
            function (JobProcessing|JobProcessed|JobExceptionOccurred $event) use ($context): void {
                if ($event->connectionName !== 'sync') {
                    $context->clear();
                }
            });

        // Ninguna migración termina bien si dejó una tabla sin proteger.
        Event::listen(MigrationsEnded::class, function (): void {
            DB::connection('pgsql_owner')->unprepared(File::get(database_path('sql/99_guardia.sql')));
        });
    }

    /** nexo_platform y nexo_owner tampoco sirven aquí: ven todas las instituciones. */
    private static function rejectPrivilegedRole(Connection $connection): void
    {
        /** @var object{role: string, privileged: bool} $row */
        $row = $connection->selectOne("select current_user as role, rolsuper or rolbypassrls or pg_has_role(current_user, 'nexo_platform', 'MEMBER') as privileged from pg_roles where rolname = current_user");

        if ($row->privileged) {
            throw new PrivilegedDatabaseRole($row->role);
        }
    }
}
