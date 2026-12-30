<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Courses\Domain\Events\DraftChanged;
use App\Modules\Identity\Mail\AccessLink;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

/** Una institución recién creada, vista desde el navegador de quien entra a ella. */
final class School
{
    public const string PASSWORD = 'clave-de-prueba';

    /** Lo que guarda el teléfono de cada administrador. */
    public const string PHONE = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

    /** El audio que usan las preguntas de ejemplo. */
    public static string $audio = '01900000-0000-7000-8000-000000000001';

    /** La imagen que usan las preguntas de ejemplo. */
    public static string $image = '01900000-0000-7000-8000-000000000002';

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
            $db->table('user_credentials')->insert([...$tenant, 'user_id' => $id, 'password_hash' => self::$hash ??= Hash::make(self::PASSWORD), 'password_changed_at' => now(),
                'two_factor_secret_enc' => $role === 'COORDINATOR' ? Crypt::encryptString(self::PHONE) : null]);
        });

        return $id;
    }

    /** Un archivo ya revisado, sin su contenido. */
    public function file(string $uploadedBy, string $purpose = 'question_audio', string $status = 'CLEAN'): string
    {
        $id = (string) Str::uuid();
        self::db()->table('files')->insert(['id' => $id, 'tenant_id' => $this->tenant, 'purpose' => $purpose, 'disk' => 'files', 'path' => $id, 'original_name' => 'voz.webm',
            'mime_type' => 'audio/webm', 'size_bytes' => 9, 'checksum' => str_repeat('0', 64), 'uploaded_by' => $uploadedBy, 'scan_status' => $status]);

        return $id;
    }

    /** Una imagen de la biblioteca, con su licencia. */
    public function picture(string $uploadedBy): string
    {
        $id = $this->file($uploadedBy, 'picture');
        self::db()->table('file_annotations')->insert(['tenant_id' => $this->tenant, 'file_id' => $id, 'alt_text' => 'Un corazón', 'author' => 'Rosa Quispe', 'license' => 'CC_BY', 'source' => 'https://ejemplo.test/corazon', 'ratio' => 1.5]);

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
        $response = $this->call('POST', '/session', ['identifier' => $identifier, 'password' => $password]);

        return $response->json('data.second_step') === true && $response->json('data.setup') === null ? $this->code() : $response;
    }

    /** Escribe el código del teléfono, sin esperar al siguiente si el de ahora ya se usó. */
    public function code(string $secret = self::PHONE): TestResponse
    {
        $totp = new Google2FA;
        $person = session('second_step.id');
        Cache::forget('totp:'.(is_string($person) ? $person : '').':'.$totp->getTimestamp());

        return $this->call('POST', '/session/code', ['code' => $totp->getCurrentOtp($secret)]);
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

    /** Los cambios de un curso publicado se quedan esperando, como cuando quien edita no puede publicar. */
    public static function changesWait(): void
    {
        app('events')->forget(DraftChanged::class);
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
