<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Permisos de un solo uso para elegir contraseña. Quien tiene correo recibe un enlace; quien no, una clave
 * temporal que le entrega su institución. En la base queda solo su huella.
 */
final readonly class AccessTokens
{
    public const string INVITATION = 'INVITATION';

    public const string RESET = 'PASSWORD_RESET';

    /** Para entrar recién elegida la contraseña en el sitio principal. No sirve para cambiarla. */
    public const string ENTRY = 'ENTRY';

    /** Sin letras ni números que se confundan al copiarlos de un papel. */
    private const string KEY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

    public function __construct(private TenantContext $context) {}

    /**
     * Emitir uno nuevo anula los anteriores de esa persona.
     *
     * @param  list<string>  $userIds
     * @return array<string, string> por persona, lo que va en su enlace
     */
    public function links(array $userIds, string $purpose): array
    {
        $links = array_combine($userIds, array_map(fn (): string => Str::random(48), $userIds));
        $this->store(array_map(self::linkHash(...), $links), $purpose, match ($purpose) {
            self::ENTRY => 5, self::RESET => 60, default => 7 * 24 * 60
        });

        return $links;
    }

    /**
     * @param  list<string>  $userIds
     * @return array<string, string> por persona, su clave temporal
     */
    public function keys(array $userIds, string $purpose): array
    {
        $keys = $hashes = [];

        foreach ($userIds as $id) {
            $key = '';
            for ($i = 0; $i < 8; $i++) {
                $key .= self::KEY_ALPHABET[random_int(0, strlen(self::KEY_ALPHABET) - 1)];
            }
            $keys[$id] = substr($key, 0, 4).'-'.substr($key, 4);
            $hashes[$id] = $this->keyHash($id, $key);
        }

        $this->store($hashes, $purpose, 30 * 24 * 60);

        return $keys;
    }

    /** @return object{id: string, user_id: string, purpose: string}|null */
    public function findLink(string $link): ?object
    {
        return $this->find(self::linkHash($link));
    }

    /** @return object{id: string, user_id: string, purpose: string}|null */
    public function findKey(string $userId, string $key): ?object
    {
        return $this->find($this->keyHash($userId, $key));
    }

    /** @return object{id: string, user_id: string, purpose: string}|null */
    public function findById(string $id): ?object
    {
        return $this->current('id', $id);
    }

    /** Verdadero solo para la primera petición, aunque lleguen dos a la vez. */
    public function consume(string $id): bool
    {
        return $this->context->elevate(fn (): bool => DB::table('auth_tokens')->where('id', $id)
            ->whereNull('used_at')->where('expires_at', '>', now())->update(['used_at' => now()]) === 1);
    }

    public function revokeAll(string $userId): void
    {
        $this->context->elevate(fn () => DB::table('auth_tokens')->where('user_id', $userId)->whereNull('used_at')->update(['used_at' => now()]));
    }

    /** @param array<string, string> $hashes */
    private function store(array $hashes, string $purpose, int $minutes): void
    {
        $this->context->elevate(function () use ($hashes, $purpose, $minutes): void {
            foreach (array_chunk($hashes, 500, true) as $chunk) {
                DB::table('auth_tokens')->whereIn('user_id', array_keys($chunk))->whereNull('used_at')->update(['used_at' => now()]);
                DB::table('auth_tokens')->insert(array_map(fn (string $id, string $hash): array => [
                    'tenant_id' => $this->context->tenantId(), 'user_id' => $id, 'purpose' => $purpose,
                    'token_hash' => $hash, 'created_at' => now(), 'expires_at' => now()->addMinutes($minutes),
                ], array_keys($chunk), $chunk));
            }
        });
    }

    /** @return object{id: string, user_id: string, purpose: string}|null */
    private function find(string $hash): ?object
    {
        return $this->current('token_hash', $hash);
    }

    /** @return object{id: string, user_id: string, purpose: string}|null */
    private function current(string $column, string $value): ?object
    {
        /** @var object{id: string, user_id: string, purpose: string}|null */
        return $this->context->elevate(fn () => DB::table('auth_tokens')->where($column, $value)
            ->whereNull('used_at')->where('expires_at', '>', now())->first(['id', 'user_id', 'purpose']));
    }

    private static function linkHash(string $link): string
    {
        return hash('sha256', "link|$link");
    }

    /** Atada a la persona: la misma clave no sirve en otra cuenta. */
    private function keyHash(string $userId, string $key): string
    {
        $normalized = (string) preg_replace('/[^A-Z0-9]/', '', mb_strtoupper($key));

        return hash('sha256', "key|$userId|$normalized");
    }
}
