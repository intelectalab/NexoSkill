<?php

declare(strict_types=1);

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;

function runGuard(string $damage): void
{
    $owner = DB::connection('pgsql_owner');
    $owner->beginTransaction();

    try {
        $owner->unprepared($damage);
        $owner->unprepared(File::get(database_path('sql/99_guardia.sql')));
    } finally {
        $owner->rollBack();
    }
}

it('aprueba el esquema actual', function (): void {
    runGuard('select 1');
})->throwsNoExceptions();

it('rechaza una migración que deja un hueco', function (string $damage, string $message): void {
    expect(fn () => runGuard($damage))->toThrow(QueryException::class, $message);
})->with([
    'tabla sin plantilla' => ['create table hueco (tenant_id uuid)', 'Tablas sin plantilla'],
    'RLS apagado' => ['alter table courses disable row level security', 'Tablas sin plantilla'],
    'política abierta' => ['create policy hueco on courses for select using (true)', 'no exigen la institución'],
    'política con O' => ['create policy hueco on courses for select using (tenant_id = app.tenant_id() or status = \'PUBLISHED\')', 'no exigen la institución'],
    'escritura abierta' => ['create policy hueco on courses for insert with check (app.is_staff())', 'no exigen la institución'],
    'clave foránea simple' => ['alter table courses add unique (id); alter table forum_likes add foreign key (course_id) references courses (id)', 'Claves foráneas sin tenant_id'],
    'tabla global nueva' => ['create table hueco (x int); grant select on hueco to nexo_app', 'Tablas globales'],
    'vista con permisos del dueño' => ['create view hueco as select tenant_id from courses; grant select on hueco to nexo_app', 'Vistas sin security_invoker'],
    'función ejecutable por todos' => ['create function app.hueco() returns int language sql security definer set search_path = pg_catalog as $$ select 1 $$', 'mal protegidas'],
]);
