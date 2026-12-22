<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Mira si alguien ya cumple y le da su certificado. Fuera de la petición: quien termina una actividad no espera. */
final class IssueCertificates implements ShouldQueue
{
    use Queueable;

    /** @param string|null $studentId null: todos los del curso */
    public function __construct(private readonly string $tenantId, private readonly string $courseId, private readonly ?string $studentId = null) {}

    public function handle(TenantContext $context, Issuer $issuer): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(fn () => $issuer->issue($this->courseId, $this->studentId)));
    }
}
