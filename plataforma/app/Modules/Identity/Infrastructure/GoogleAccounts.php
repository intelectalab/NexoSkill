<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Contracts\Session\Session;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Preguntarle a Google quién es. Google vuelve al dominio principal y de ahí a la institución, que cambia el código por la
 * cuenta. El código solo sirve en el navegador que empezó: lo prueba su sesión.
 */
final readonly class GoogleAccounts
{
    private const string KEY = 'google';

    private const int SECONDS = 600;

    public function __construct(private TenantContext $context) {}

    /** @param string $from la dirección desde donde entra, para volver a la misma */
    public function begin(Session $session, string $host, string $from): string
    {
        $begun = ['tenant' => $this->context->tenantId(), 'nonce' => Str::random(40), 'verifier' => Str::random(64), 'at' => now()->getTimestamp()];
        $session->put(self::KEY, $begun);

        return 'https://accounts.google.com/o/oauth2/v2/auth?'.http_build_query([
            'client_id' => config()->string('services.google.client_id'), 'redirect_uri' => self::callback(), 'response_type' => 'code', 'scope' => 'openid email',
            'state' => self::state($begun, $host, $from),
            'nonce' => $begun['nonce'], 'code_challenge_method' => 'S256', 'prompt' => 'select_account',
            'code_challenge' => rtrim(strtr(base64_encode(hash('sha256', $begun['verifier'], true)), '+/', '-_'), '='),
        ]);
    }

    /** A qué dirección volver, o null si lo que trae no lo escribió este servidor o ya venció. */
    public static function backFrom(string $state): ?string
    {
        return self::read($state)['back'] ?? null;
    }

    /** El correo que Google confirmó, o null si algo no cuadra. */
    public function finish(Session $session, string $code, string $state): ?string
    {
        /** @var array{tenant: string, nonce: string, verifier: string, at: int}|null $begun */
        $begun = $session->pull(self::KEY);
        $read = self::read($state);
        if ($begun === null || $read === null || $begun['tenant'] !== $this->context->tenantId() || ! hash_equals($begun['nonce'], $read['nonce'])) {
            return null;
        }
        try {
            $answer = Http::asForm()->timeout(10)->post('https://oauth2.googleapis.com/token', [
                'grant_type' => 'authorization_code', 'code' => $code, 'redirect_uri' => self::callback(), 'code_verifier' => $begun['verifier'],
                'client_id' => config()->string('services.google.client_id'), 'client_secret' => config()->string('services.google.client_secret'),
            ]);
        } catch (ConnectionException) {
            return null;
        }
        $token = $answer->successful() ? $answer->json('id_token') : null;
        // Llega directo de Google por una conexión cifrada: no hace falta comprobar además su firma
        $claims = is_string($token) ? json_decode((string) base64_decode(strtr(explode('.', $token)[1] ?? '', '-_', '+/'), true), true) : null;
        $valid = is_array($claims)
            && ($claims['aud'] ?? null) === config()->string('services.google.client_id')
            && in_array($claims['iss'] ?? null, ['https://accounts.google.com', 'accounts.google.com'], true)
            && ($claims['nonce'] ?? null) === $begun['nonce']
            && ($claims['exp'] ?? 0) > now()->getTimestamp()
            && ($claims['email_verified'] ?? null) === true
            && is_string($claims['email'] ?? null);

        return $valid ? mb_strtolower($claims['email']) : null;
    }

    /**
     * Lo que viaja con el proveedor y vuelve: cifrado, solo lo entiende este servidor.
     *
     * @param  array{nonce: string, at: int, ...}  $begun
     */
    public static function state(array $begun, string $host, string $from): string
    {
        return Crypt::encryptString(json_encode(['nonce' => $begun['nonce'], 'back' => self::back($host, $from), 'at' => $begun['at']], JSON_THROW_ON_ERROR));
    }

    /** @return array{nonce: string, back: string, at: int}|null */
    public static function read(string $state): ?array
    {
        try {
            /** @var array{nonce: string, back: string, at: int} $read */
            $read = json_decode(Crypt::decryptString($state), true, 512, JSON_THROW_ON_ERROR);
        } catch (DecryptException) {
            return null;
        }

        return now()->getTimestamp() - $read['at'] > self::SECONDS ? null : $read;
    }

    /** Su subdominio o su ruta, la que esté usando: la sesión vale solo ahí. Cualquier otra dirección se ignora. */
    private static function back(string $host, string $from): string
    {
        $slug = Str::before($host, '.');
        $usual = str_replace('{slug}', $slug, config()->string('tenancy.institution_url'));
        $domain = config()->string('tenancy.domain');
        $ours = preg_match('#^https?://[^/?\#@\\\\]+(/[a-z0-9-]+)?$#D', $from) === 1
            && in_array(parse_url($from, PHP_URL_HOST).(parse_url($from, PHP_URL_PATH) ?: ''), ["$slug.$domain", "$domain/$slug"], true);

        return $ours ? $from : $usual;
    }

    public static function callback(string $with = 'google'): string
    {
        $usual = config()->string('tenancy.institution_url');
        $port = parse_url(str_replace('{slug}', 'x', $usual), PHP_URL_PORT);

        return parse_url(str_replace('{slug}', 'x', $usual), PHP_URL_SCHEME).'://'.config()->string('tenancy.domain').(is_int($port) ? ":$port" : '')."/api/v1/$with/callback";
    }
}
