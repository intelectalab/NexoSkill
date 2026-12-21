<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Identity\Mail\AccessLink;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Una institución recién creada, vista desde el navegador de quien entra a ella. */
final class School
{
    public const string PASSWORD = 'clave-de-prueba';

    public string $tenant;

    public string $slug;

    private static ?string $hash = null;

    public function __construct(private readonly TestCase $test)
    {
        $this->tenant = (string) Str::uuid();
        $this->slug = 'esc-'.Str::lower(Str::random(10));
        self::db()->table('tenants')->insert(['id' => $this->tenant, 'name' => 'Colegio de Prueba', 'slug' => $this->slug]);
        self::db()->table('tenant_settings')->insert(['tenant_id' => $this->tenant]);
    }

    /** Alguien que ya eligió su contraseña. */
    public function person(string $role = 'STUDENT', ?string $email = null, ?string $code = null, string $birthDate = '2000-01-01'): string
    {
        $id = (string) Str::uuid();
        $tenant = ['tenant_id' => $this->tenant];

        self::asSystem(function (Connection $db) use ($id, $tenant, $role, $email, $code, $birthDate): void {
            $db->table('users')->insert([...$tenant, 'id' => $id, 'first_name' => 'Ana', 'last_name' => 'Prueba', 'email' => $email]);
            $db->table('user_roles')->insert([...$tenant, 'user_id' => $id, 'role_id' => $db->table('roles')->where('tenant_id', $this->tenant)->where('base_role', $role)->value('id')]);
            $db->table('learner_profiles')->where('user_id', $id)->update(['birth_date' => $birthDate, 'student_code' => $code]);
            $db->table('user_credentials')->insert([...$tenant, 'user_id' => $id, 'password_hash' => self::$hash ??= Hash::make(self::PASSWORD), 'password_changed_at' => now()]);
        });

        return $id;
    }

    /** Crea un administrador y entra con él. */
    public function asAdmin(): self
    {
        $this->person('COORDINATOR', 'admin@ejemplo.test');
        $this->signIn('admin@ejemplo.test')->assertOk();

        return $this;
    }

    public function signIn(string $identifier, string $password = self::PASSWORD): TestResponse
    {
        return $this->call('POST', '/session', ['identifier' => $identifier, 'password' => $password]);
    }

    /** @param array<string, mixed> $data */
    public function call(string $method, string $path, array $data = []): TestResponse
    {
        $files = array_filter($data, is_object(...));
        $url = "http://{$this->slug}.nexoskill.test/api/v1$path";

        return $files === []
            ? $this->test->json($method, $url, $data)
            : $this->test->post($url, $data, ['Accept' => 'application/json']);
    }

    public function status(string $person): string
    {
        return self::db()->table('users')->where('id', $person)->value('status');
    }

    /** @return list<string> */
    public function audit(string $person): array
    {
        return self::db()->table('audit_events')->where('subject_id', $person)->orderBy('created_at')->pluck('action')->all();
    }

    /** Lo que lleva el enlace del último correo que recibió esa dirección. */
    public static function linkSentTo(string $email): ?string
    {
        $mail = Mail::sent(AccessLink::class, fn (AccessLink $m): bool => $m->hasTo($email))->last();

        return $mail instanceof AccessLink ? Str::after($mail->url, '#') : null;
    }

    /** Los disparadores miran el rol, también cuando escribe la conexión de plataforma. */
    public static function asSystem(callable $write): void
    {
        self::db()->transaction(function (Connection $db) use ($write): void {
            $db->select("select set_config('app.user_role', 'SYSTEM', true)");
            $write($db);
        });
    }

    public static function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
