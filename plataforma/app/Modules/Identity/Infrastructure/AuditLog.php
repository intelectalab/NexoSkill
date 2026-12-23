<?php

declare(strict_types=1);

namespace App\Modules\Identity\Infrastructure;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/** Quién hizo qué con las personas de la institución. Nunca lleva contraseñas, enlaces ni claves. */
final readonly class AuditLog implements AuditTrail
{
    public function __construct(private TenantContext $context) {}

    public function note(string $action, string $subjectType, ?string $subjectId, array $changes = []): void
    {
        $this->context->elevate(fn () => DB::table('audit_events')->insert([
            'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->context->userId(), 'action' => $action,
            'subject_type' => $subjectType, 'subject_id' => $subjectId, 'ip_address' => request()->ip(),
            'changes_json' => json_encode((object) $changes, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
        ]));
    }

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
