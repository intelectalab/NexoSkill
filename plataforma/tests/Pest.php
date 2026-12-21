<?php

declare(strict_types=1);

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

pest()->extend(TestCase::class)->in('Feature', 'Isolation');

/** @return list<string> tablas con tenant_id que la aplicación puede leer */
function tenantTables(): array
{
    return array_column(DB::select("select c.relname as name from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id'
        where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace and has_table_privilege('nexo_app', c.oid, 'SELECT') order by 1"), 'name');
}
