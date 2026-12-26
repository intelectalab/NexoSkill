<?php

declare(strict_types=1);

namespace App\Modules\Files\Application;

use App\Modules\Billing\Application\Contracts\Plan;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** Todas las instituciones comparten el disco: una sola persona no puede llenarlo, y una institución tampoco. */
final readonly class UploadQuota
{
    public function __construct(private TenantContext $context, private Plan $plan) {}

    /** Para lo que se copia desde otra cuenta: cuenta el espacio de la institución, no lo que una persona sube en un día. */
    public function room(int $bytes): void
    {
        $used = (int) $this->context->elevate(fn (): mixed => DB::table('files')->where('scan_status', '<>', 'INFECTED')->sum('size_bytes'));
        if ($used + $bytes > config()->integer('filesystems.quota.institution_gb') * 1024 ** 3 || ! $this->plan->fits('STORAGE_MB', (int) ceil($bytes / 1048576))) {
            throw ValidationException::withMessages(['file' => 'Sus archivos no caben en el espacio de la institución.']);
        }
    }

    public function check(int $bytes, string $field = 'file'): void
    {
        /** @var object{mine: int|string, everyone: int|string} $used */
        $used = $this->context->elevate(fn () => DB::selectOne(
            "select coalesce(sum(size_bytes) filter (where uploaded_by = ? and created_at > now() - interval '1 day'), 0) as mine, coalesce(sum(size_bytes), 0) as everyone
               from files where tenant_id = ? and scan_status <> 'INFECTED'",
            [$this->context->userId(), $this->context->tenantId()],
        ));
        $limits = $this->context->role() === 'STUDENT' ? config()->integer('filesystems.quota.student_day_mb') : config()->integer('filesystems.quota.staff_day_mb');
        $problem = match (true) {
            (int) $used->mine + $bytes > $limits * 1024 * 1024 => 'Hoy ya subiste mucho. Vuelve a intentar mañana.',
            (int) $used->everyone + $bytes > config()->integer('filesystems.quota.institution_gb') * 1024 ** 3 => 'Tu institución ya no tiene espacio para más archivos. Avisa a quien la administra.',
            default => null,
        };
        if ($problem !== null) {
            throw ValidationException::withMessages([$field => $problem]);
        }
    }
}
