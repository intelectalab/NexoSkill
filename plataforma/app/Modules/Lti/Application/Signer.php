<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Shared\Tenancy\TenantContext;
use Firebase\JWT\JWT;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** La clave con que la institución firma lo que manda a otra plataforma, y sus direcciones. */
final readonly class Signer
{
    public function __construct(private TenantContext $context) {}

    /** Donde está esta institución: «https://colegio.nexoskill.com». */
    public function home(): string
    {
        return str_replace('{slug}', (string) DB::table('tenants')->value('slug'), config()->string('tenancy.institution_url'));
    }

    public function address(string $path): string
    {
        return "{$this->home()}/api/v1/lti/$path";
    }

    /** @return array{keys: list<array<string, string>>} */
    public function keys(): array
    {
        $this->key();

        /** @var list<string> $all */
        $all = $this->context->elevate(fn (): array => DB::table('lti_keys')->orderByDesc('created_at')->pluck('public_jwk')->all());

        return ['keys' => array_map(self::decoded(...), $all)];
    }

    /** @param array<string, mixed> $claims */
    public function sign(array $claims, int $seconds): string
    {
        $key = $this->key();

        return JWT::encode(['iat' => time(), 'exp' => time() + $seconds, 'nonce' => Str::random(32), 'jti' => Str::random(32), ...$claims], Crypt::decryptString($key['private']), 'RS256', $key['kid']);
    }

    /** @return array{kid: string, private: string} */
    private function key(): array
    {
        return $this->context->elevate(fn (): array => DB::transaction(function (): array {
            $find = fn (): ?object => DB::table('lti_keys')->orderByDesc('created_at')->first(['public_jwk', 'private_enc']);
            $row = $find();
            if ($row === null) {
                // Dos a la vez no crean dos
                DB::table('tenant_settings')->lockForUpdate()->value('tenant_id');
                $row = $find() ?? $this->create();
            }

            return ['kid' => self::decoded($row->public_jwk)['kid'], 'private' => $row->private_enc];
        }));
    }

    /** @return object{public_jwk: string, private_enc: string} */
    private function create(): object
    {
        $pair = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]) ?: throw new RuntimeException('No se pudo crear la clave.');
        openssl_pkey_export($pair, $private);
        $details = openssl_pkey_get_details($pair);
        $id = (string) Str::uuid7();
        /** @var array{rsa: array{n: string, e: string}} $details */
        $row = ['public_jwk' => json_encode(['kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig', 'kid' => $id, 'n' => JWT::urlsafeB64Encode($details['rsa']['n']), 'e' => JWT::urlsafeB64Encode($details['rsa']['e'])], JSON_THROW_ON_ERROR), 'private_enc' => Crypt::encryptString((string) $private)];
        DB::table('lti_keys')->insert([...$row, 'id' => $id, 'tenant_id' => $this->context->tenantId()]);

        return (object) $row;
    }

    /** @return array<string, string> */
    private static function decoded(string $jwk): array
    {
        /** @var array<string, string> */
        return json_decode($jwk, true, flags: JSON_THROW_ON_ERROR);
    }
}
