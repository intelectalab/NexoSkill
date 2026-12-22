<?php

declare(strict_types=1);

// Una institución inventada para la prueba de carga: un docente y 300 alumnos, todos con la misma contraseña.
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

require '/app/vendor/autoload.php';
(require '/app/bootstrap/app.php')->make(Kernel::class)->bootstrap();

$password = getenv('CLAVE') ?: exit("Falta CLAVE\n");
$tenant = (string) Str::uuid();
DB::connection('pgsql_platform')->transaction(function ($db) use ($tenant, $password): void {
    $db->select("select set_config('app.user_role', 'SYSTEM', true)");
    $db->table('tenants')->insert(['id' => $tenant, 'name' => 'Colegio de Carga', 'slug' => 'carga']);
    $db->table('tenant_settings')->insert(['tenant_id' => $tenant]);
    $roles = $db->table('roles')->where('tenant_id', $tenant)->pluck('id', 'base_role');
    $hash = Hash::make($password);
    foreach (['docente' => 'TEACHER', ...array_fill_keys(array_map(fn (int $n): string => "alumno$n", range(1, 300)), 'STUDENT')] as $name => $role) {
        $id = (string) Str::uuid();
        $db->table('users')->insert(['tenant_id' => $tenant, 'id' => $id, 'email' => "$name@carga.test", 'first_name' => ucfirst($name), 'last_name' => 'Carga', 'status' => 'ACTIVE']);
        $db->table('user_roles')->insert(['tenant_id' => $tenant, 'user_id' => $id, 'role_id' => $roles[$role]]);
        $db->table('learner_profiles')->where('user_id', $id)->update(['birth_date' => '2000-01-01']);
        $db->table('user_credentials')->insert(['tenant_id' => $tenant, 'user_id' => $id, 'password_hash' => $hash, 'password_changed_at' => now()]);
    }
});
echo "$tenant\n";
