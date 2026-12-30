<?php

declare(strict_types=1);

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Las pruebas usan PostgreSQL de verdad y entran como nexo_app, igual que la plataforma.
 * La base nexo_test se crea de nuevo una vez por ejecución; cada prueba usa instituciones propias.
 */
abstract class TestCase extends BaseTestCase
{
    private static bool $migrated = false;

    protected function setUp(): void
    {
        parent::setUp();

        if (! self::$migrated) {
            self::rebuildDatabase();
            self::$migrated = true;
        }
    }

    protected function tearDown(): void
    {
        // Cada prueba arranca otra aplicación: sin esto quedarían conexiones abiertas.
        foreach (array_keys(DB::getConnections()) as $name) {
            DB::disconnect($name);
        }

        parent::tearDown();

        // Leer un archivo pone un tope de dos minutos, que aquí seguiría contando para todas las pruebas que faltan
        set_time_limit(0);
    }

    private static function rebuildDatabase(): void
    {
        $owner = DB::connection('pgsql_owner');

        // nexo_test_2, nexo_test_3… permiten correr dos grupos de pruebas a la vez
        if (preg_match('/^nexo_test(_\d)?$/', $owner->getDatabaseName()) !== 1) {
            throw new RuntimeException('Las pruebas borran la base: solo corren en nexo_test.');
        }

        $owner->unprepared("DROP SCHEMA IF EXISTS app CASCADE; DO $$ DECLARE t text; BEGIN
            FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('DROP TABLE public.%I CASCADE', t); END LOOP; END $$");

        Artisan::call('migrate', ['--database' => 'pgsql_owner', '--force' => true]);
    }
}
