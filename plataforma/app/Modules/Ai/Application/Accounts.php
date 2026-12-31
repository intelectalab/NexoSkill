<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Application\Contracts\AiAccess;
use App\Modules\Ai\Domain\Vendor;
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
     * @param  Vendor|null  $only  con otro proveedor no se sigue: su llave no se manda a quien no es
     *
     * @throws AiFailed
     */
    public function of(string $jobId, ?Vendor $only = null): Account
    {
        return $this->context->elevate(function () use ($jobId, $only): Account {
            $isOwn = (bool) DB::table('ai_jobs')->where('tenant_id', $this->context->tenantId())->where('id', $jobId)->value('own_key');
            [$key, $vendor] = $isOwn ? $this->open() : [config()->string('services.ai.key'), Vendor::server()];
            if ($only !== null && $only !== $vendor) {
                $key = null;
            }

            return $key === null || $key === '' ? throw new AiFailed('No hay llave para ese pedido de IA', say: $isOwn ? self::GONE : null) : new Account($key, $isOwn, $vendor);
        });
    }

    /** Con qué proveedor se crea aquí. */
    public function vendor(): Vendor
    {
        $own = $this->connection();

        return $own === null ? Vendor::server() : Vendor::from($own['provider']);
    }

    /** @return array{provider: string, secret_last: string, connected_at: string}|null lo que ve la administración: nunca la llave */
    public function connection(): ?array
    {
        $row = $this->context->elevate(fn () => DB::table('ai_own_keys')->where('tenant_id', $this->context->tenantId())->first(['provider', 'secret_last', 'connected_at']));

        return $row === null ? null : ['provider' => (string) $row->provider, 'secret_last' => (string) $row->secret_last, 'connected_at' => (string) $row->connected_at];
    }

    public function connect(#[SensitiveParameter] string $key, Vendor $vendor): void
    {
        $this->context->elevate(fn () => DB::transaction(function () use ($key, $vendor): void {
            $tenant = (string) $this->context->tenantId();
            $row = ['provider' => $vendor->value, 'secret_enc' => Crypt::encryptString("$tenant|$key"), 'secret_last' => substr($key, -4), 'connected_at' => now()];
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

    /** @return array{?string, Vendor} */
    private function open(): array
    {
        $tenant = (string) $this->context->tenantId();
        $row = DB::table('ai_own_keys')->where('tenant_id', $tenant)->first(['provider', 'secret_enc']);
        if ($row === null) {
            return [null, Vendor::server()];
        }
        try {
            $vendor = Vendor::from((string) $row->provider);
            [$of, $key] = [...explode('|', Crypt::decryptString((string) $row->secret_enc), 2), ''];
        } catch (DecryptException) {
            // Cambió la llave de la aplicación: hay que volver a pegarla
            return [null, $vendor];
        }

        return $of === $tenant ? [$key, $vendor] : throw new RuntimeException('Una llave de IA está guardada en otra institución');
    }
}
