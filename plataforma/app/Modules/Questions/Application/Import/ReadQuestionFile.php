<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

/** Lee uno de los archivos subidos. Si falla, los demás siguen. */
final class ReadQuestionFile implements ShouldQueue
{
    use Queueable;

    public int $timeout = 300;

    public int $tries = 1;

    public function __construct(public readonly string $tenantId, public readonly string $id)
    {
        $this->onConnection(config()->string('queue.long'));
        $this->onQueue('long');
    }

    public function handle(TenantContext $context, Readings $readings, ImportQuestions $import): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(fn () => $readings->read($this->id, $import)));
    }

    public function failed(?Throwable $e): void
    {
        $context = app(TenantContext::class);
        $context->runForTenant($this->tenantId, fn () => $context->elevate(fn () => app(Readings::class)->fail($this->id)));
    }
}
