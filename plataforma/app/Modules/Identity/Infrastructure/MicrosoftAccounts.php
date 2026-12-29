<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Session\Session;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Preguntarle a Microsoft quién es, con el mismo camino que Google. Solo se acepta el Microsoft 365 de la institución:
 * fuera de él, cualquiera puede ponerse el correo de otro. Por eso cuenta su nombre de usuario ahí, que solo cambia
 * quien administra ese Microsoft 365, y no el correo que cada persona escribió en su perfil.
 */
final readonly class MicrosoftAccounts
{
    private const string KEY = 'microsoft';

    private const string HOST = 'https://login.microsoftonline.com/';

    public function __construct(private TenantContext $context) {}

    /** @param string $of el dominio o el identificador del Microsoft 365 de la institución */
    public function begin(Session $session, string $of, string $host, string $from): string
    {
        $begun = ['tenant' => $this->context->tenantId(), 'of' => $of, 'nonce' => Str::random(40), 'verifier' => Str::random(64), 'at' => now()->getTimestamp()];
        $session->put(self::KEY, $begun);

        return self::HOST.rawurlencode($of).'/oauth2/v2.0/authorize?'.http_build_query([
            'client_id' => config()->string('services.microsoft.client_id'), 'redirect_uri' => GoogleAccounts::callback('microsoft'), 'response_type' => 'code', 'response_mode' => 'query', 'scope' => 'openid profile',
            'state' => GoogleAccounts::state($begun, $host, $from), 'nonce' => $begun['nonce'], 'prompt' => 'select_account', 'code_challenge_method' => 'S256',
            'code_challenge' => rtrim(strtr(base64_encode(hash('sha256', $begun['verifier'], true)), '+/', '-_'), '='),
        ]);
    }

    /** Su nombre de usuario en el Microsoft 365 de la institución, o null si algo no cuadra. */
    public function finish(Session $session, string $of, string $code, string $state): ?string
    {
        /** @var array{tenant: string, of: string, nonce: string, verifier: string, at: int}|null $begun */
        $begun = $session->pull(self::KEY);
        $read = GoogleAccounts::read($state);
        if ($begun === null || $read === null || $begun['tenant'] !== $this->context->tenantId() || $begun['of'] !== $of || ! hash_equals($begun['nonce'], $read['nonce'])) {
            return null;
        }
        try {
            $answer = Http::asForm()->timeout(10)->post(self::HOST.rawurlencode($of).'/oauth2/v2.0/token', [
                'grant_type' => 'authorization_code', 'code' => $code, 'redirect_uri' => GoogleAccounts::callback('microsoft'), 'code_verifier' => $begun['verifier'], 'scope' => 'openid profile',
                'client_id' => config()->string('services.microsoft.client_id'), 'client_secret' => config()->string('services.microsoft.client_secret'),
            ]);
        } catch (ConnectionException) {
            return null;
        }
        $token = $answer->successful() ? $answer->json('id_token') : null;
        // Llega directo de Microsoft por una conexión cifrada: no hace falta comprobar además su firma
        $claims = is_string($token) ? json_decode((string) base64_decode(strtr(explode('.', $token)[1] ?? '', '-_', '+/'), true), true) : null;
        $valid = is_array($claims)
            && ($claims['aud'] ?? null) === config()->string('services.microsoft.client_id')
            && is_string($claims['tid'] ?? null) && ($claims['iss'] ?? null) === self::HOST.$claims['tid'].'/v2.0'
            // Con el identificador se comprueba además que sea ese; con el dominio, lo comprueba Microsoft por la dirección
            && (! Str::isUuid($of) || $claims['tid'] === $of)
            && ($claims['nonce'] ?? null) === $begun['nonce']
            && ($claims['exp'] ?? 0) > now()->getTimestamp()
            // Un invitado de otra empresa no es de la institución
            && is_string($claims['preferred_username'] ?? null) && ! str_contains($claims['preferred_username'], '#') && ! isset($claims['idp']);

        return $valid ? mb_strtolower($claims['preferred_username']) : null;
    }
}
