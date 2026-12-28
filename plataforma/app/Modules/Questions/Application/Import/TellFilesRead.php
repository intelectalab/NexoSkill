<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Le avisa a quien subió los archivos, si no se quedó a verlos. */
final class TellFilesRead implements ShouldQueue
{
    use Queueable;

    public function __construct(public readonly string $tenantId, public readonly string $batchId) {}

    public function handle(TenantContext $context, Readings $readings): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(fn () => $readings->tell($this->batchId)));
    }
}
