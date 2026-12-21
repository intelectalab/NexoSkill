<?php

declare(strict_types=1);

namespace App\Shared\Database;

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;

/**
 * El esquema se escribe en SQL (database/sql) porque lleva políticas, disparadores y permisos.
 * Una migración aplicada no se edita: un cambio va en un archivo nuevo. No hay vuelta atrás automática.
 */
abstract class SqlMigration extends Migration
{
    /** @var string */
    protected $connection = 'pgsql_owner';

    /** @return list<string> archivos de database/sql, en orden y sin extensión */
    abstract protected function files(): array;

    final public function up(): void
    {
        foreach ($this->files() as $file) {
            DB::connection($this->connection)->unprepared(File::get(database_path("sql/$file.sql")));
        }
    }
}
