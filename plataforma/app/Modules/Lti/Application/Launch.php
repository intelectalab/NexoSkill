<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;
use Throwable;

/**
 * El saludo entre Moodle y NexoSkill (OpenID Connect): Moodle avisa que alguien quiere entrar, se le pide que lo confirme y responde con un permiso firmado.
 *
 * @phpstan-type Claims array<string, mixed>
 */
final readonly class Launch
{
    public const string CLAIM = 'https://purl.imsglobal.org/spec/lti/claim/';

    private const int MINUTES = 10;

    private const string UNKNOWN = 'Este Moodle no está conectado con la institución. Avisa a quien administra tu Moodle.';

    private const string STALE = 'El ingreso tardó demasiado o ya se usó. Vuelve a tu curso de Moodle y ábrelo otra vez.';

    public function __construct(private TenantContext $context, private Signer $signer, private TheirKeys $keys) {}

    /**
     * @return string adónde se manda el navegador para que Moodle confirme quién es
     *
     * @throws Refused
     */
    public function begin(string $issuer, string $clientId, string $hint, string $messageHint, string $browser): string
    {
        $platform = $this->context->elevate(fn (): ?object => DB::table('lti_platforms')->where('issuer', $issuer)->when($clientId !== '', fn ($q) => $q->where('client_id', $clientId))->where('status', 'ACTIVE')->orderByDesc('created_at')->first(['id', 'client_id', 'auth_url']))
            ?? throw new Refused(self::UNKNOWN, "issuer $issuer");
        [$state, $nonce] = [Str::random(43), Str::random(43)];
        Cache::put($this->key('state', $state), ['platform' => $platform->id, 'nonce' => $nonce, 'browser' => hash('sha256', $browser)], now()->addMinutes(self::MINUTES));

        return $platform->auth_url.(str_contains($platform->auth_url, '?') ? '&' : '?').http_build_query([
            'scope' => 'openid', 'response_type' => 'id_token', 'response_mode' => 'form_post', 'prompt' => 'none', 'client_id' => $platform->client_id,
            'redirect_uri' => $this->signer->address('launch'), 'login_hint' => $hint, 'state' => $state, 'nonce' => $nonce, ...($messageHint === '' ? [] : ['lti_message_hint' => $messageHint]),
        ]);
    }

    /**
     * Lo que respondió Moodle, ya comprobado.
     *
     * @return array{platform: stdClass, claims: Claims, same: bool} same: es el mismo navegador que empezó. Dentro de un marco casi ninguno deja comprobarlo
     *
     * @throws Refused
     */
    public function finish(string $state, string $token, string $browser): array
    {
        /** @var array{platform: string, nonce: string, browser: string}|null $begun */
        $begun = $state === '' ? null : Cache::pull($this->key('state', $state));
        if ($begun === null) {
            throw new Refused(self::STALE);
        }
        /** @var stdClass $platform */
        $platform = $this->context->elevate(fn (): ?object => DB::table('lti_platforms')->where('id', $begun['platform'])->where('status', 'ACTIVE')->first()) ?? throw new Refused(self::UNKNOWN);
        $claims = $this->read($platform, $token);
        $audience = (array) ($claims['aud'] ?? []);
        $deployment = $claims[self::CLAIM.'deployment_id'] ?? null;
        if (($claims['iss'] ?? null) !== $platform->issuer || ! in_array($platform->client_id, $audience, true) || (count($audience) > 1 && ($claims['azp'] ?? null) !== $platform->client_id)
            || ! is_string($claims['nonce'] ?? null) || ! hash_equals($begun['nonce'], $claims['nonce']) || ! isset($claims['exp']) || ($claims[self::CLAIM.'version'] ?? null) !== '1.3.0'
            || ! is_scalar($deployment) || ($platform->deployment_id !== null && $platform->deployment_id !== (string) $deployment)) {
            throw new Refused(self::UNKNOWN, 'El permiso no es para esta conexión.');
        }
        $this->context->elevate(fn () => DB::table('lti_platforms')->where('id', $platform->id)->update(['deployment_id' => (string) $deployment, 'last_used_at' => now()]));

        return ['platform' => $platform, 'claims' => $claims, 'same' => $browser !== '' && hash_equals($begun['browser'], hash('sha256', $browser))];
    }

    /** @return Claims */
    private function read(stdClass $platform, string $token): array
    {
        try {
            return $this->keys->read($token, $platform->jwks_url, $platform->id);
        } catch (Throwable $e) {
            throw new Refused('No pudimos comprobar que vienes de tu Moodle. Vuelve a tu curso y ábrelo otra vez.', $e->getMessage());
        }
    }

    public function key(string $what, string $secret): string
    {
        return "lti:$what:{$this->context->tenantId()}:".hash('sha256', $secret);
    }
}
