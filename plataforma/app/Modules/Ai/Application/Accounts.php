<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Application\Contracts\AiAccess;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use SensitiveParameter;

/**
 * La llave de IA de cada institución. Se busca siempre por la institución en curso, también en la cola, y guardada lleva
 * dentro de quién es: una fila copiada a otra institución no sirve.
 */
final readonly class Accounts implements AiAccess
{
    private const string GONE = 'La llave de IA de tu institución se quitó mientras se escribía. Pídelo otra vez.';

    public function __construct(private TenantContext $context, private AuditTrail $audit) {}

    public function isOpen(): bool
    {
        return config()->string('services.ai.key') !== '' || $this->isOwn();
    }

    public function isOwn(): bool
    {
        return $this->context->tenantId() !== null && $this->context->elevate(fn (): bool => DB::table('ai_own_keys')->where('tenant_id', $this->context->tenantId())->exists());
    }

    /**
     * La cuenta con la que se apartó ese pedido. Si era la de la institución y ya no está, no se usa la de la plataforma: nadie le
     * descontó créditos.
     *
     * @throws AiFailed
     */
    public function of(string $jobId): Account
    {
        return $this->context->elevate(function () use ($jobId): Account {
            $isOwn = (bool) DB::table('ai_jobs')->where('tenant_id', $this->context->tenantId())->where('id', $jobId)->value('own_key');
            $key = $isOwn ? $this->open() : config()->string('services.ai.key');

            return $key === null || $key === '' ? throw new AiFailed('No hay llave para ese pedido de IA', say: $isOwn ? self::GONE : null) : new Account($key, $isOwn);
        });
    }

    /** @return array{secret_last: string, connected_at: string}|null lo que ve la administración: nunca la llave */
    public function connection(): ?array
    {
        $row = $this->context->elevate(fn () => DB::table('ai_own_keys')->where('tenant_id', $this->context->tenantId())->first(['secret_last', 'connected_at']));

        return $row === null ? null : ['secret_last' => (string) $row->secret_last, 'connected_at' => (string) $row->connected_at];
    }

    public function connect(#[SensitiveParameter] string $key): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($key): void {
            $tenant = (string) $this->context->tenantId();
            $row = ['secret_enc' => Crypt::encryptString("$tenant|$key"), 'secret_last' => substr($key, -4), 'connected_at' => now()];
            DB::table('ai_own_keys')->upsert([['tenant_id' => $tenant, ...$row]], ['tenant_id'], array_keys($row));
            $this->audit->note('institution.ai_connected', 'institution', $tenant);
        }));
    }

    public function disconnect(): void
    {
        $this->context->elevate(fn () => DB::transaction(function (): void {
            $tenant = $this->context->tenantId();
            DB::table('ai_own_keys')->where('tenant_id', $tenant)->delete() > 0 && $this->audit->note('institution.ai_disconnected', 'institution', $tenant);
        }));
    }

    private function open(): ?string
    {
        $tenant = (string) $this->context->tenantId();
        $enc = DB::table('ai_own_keys')->where('tenant_id', $tenant)->value('secret_enc');
        if (! is_string($enc)) {
            return null;
        }
        try {
            [$of, $key] = [...explode('|', Crypt::decryptString($enc), 2), ''];
        } catch (DecryptException) {
            // Cambió la llave de la aplicación: hay que volver a pegarla
            return null;
        }

        return $of === $tenant ? $key : throw new RuntimeException('Una llave de IA está guardada en otra institución');
    }
}
