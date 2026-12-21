<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/** Quién hizo qué con las personas de la institución. Nunca lleva contraseñas, enlaces ni claves. */
final readonly class AuditLog
{
    public function __construct(private TenantContext $context) {}

    /**
     * @param  list<string>  $personIds
     * @param  array<string, mixed>  $changes
     */
    public function record(string $action, array $personIds, array $changes = [], ?string $actor = null): void
    {
        $ip = request()->ip();
        $actor ??= $this->context->userId();

        $this->context->elevate(function () use ($action, $personIds, $changes, $ip, $actor): void {
            foreach (array_chunk($personIds, 500) as $chunk) {
                DB::table('audit_events')->insert(array_map(fn (string $id): array => [
                    'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $actor, 'action' => $action,
                    'subject_type' => 'person', 'subject_id' => $id, 'ip_address' => $ip,
                    'changes_json' => json_encode((object) $changes, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                ], $chunk));
            }
        });
    }
}
