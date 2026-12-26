<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Shared\Security\OutsideWeb;
use App\Shared\Tenancy\TenantContext;
use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Illuminate\Support\Facades\Cache;

/** Lee lo que firmó otra plataforma, con las claves que ella publica. */
final readonly class TheirKeys
{
    public function __construct(private TenantContext $context) {}

    /**
     * @param  string  $owner  de quién son las claves, para guardarlas
     * @return array<string, mixed>
     */
    public function read(string $token, string $url, string $owner): array
    {
        JWT::$leeway = 60;
        $kid = json_decode(JWT::urlsafeB64Decode(explode('.', $token)[0]), true, 4, JSON_THROW_ON_ERROR)['kid'] ?? null;

        /** @var array<string, mixed> */
        return json_decode(json_encode(JWT::decode($token, JWK::parseKeySet($this->from($url, $owner, is_string($kid) ? $kid : ''), 'RS256')), JSON_THROW_ON_ERROR), true, 64, JSON_THROW_ON_ERROR);
    }

    /**
     * Sus claves cambian de vez en cuando: si la que firma no está entre las guardadas, se piden otra vez, sin pasar de una por minuto.
     *
     * @return array{keys: list<array<string, mixed>>}
     */
    private function from(string $url, string $owner, string $kid): array
    {
        $key = "lti:keys:{$this->context->tenantId()}:".hash('sha256', "$owner $url");
        /** @var array{keys: list<array<string, mixed>>}|null $keys */
        $keys = Cache::get($key);
        if ($keys === null || (! in_array($kid, array_column($keys['keys'], 'kid'), true) && Cache::add("$key:asked", true, 60))) {
            $found = OutsideWeb::to($url)->get($url)->throw()->json('keys');
            $keys = ['keys' => is_array($found) ? array_values(array_filter($found, fn (mixed $k): bool => is_array($k) && ($k['kty'] ?? null) === 'RSA')) : []];
            Cache::put($key, $keys, now()->addHours(12));
        }

        return $keys;
    }
}
