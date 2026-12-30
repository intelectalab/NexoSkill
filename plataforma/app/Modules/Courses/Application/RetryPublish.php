<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Muestra un cambio que esperaba al antivirus, a nombre de quien lo hizo. */
final class RetryPublish implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public function __construct(private readonly string $tenantId, private readonly string $personId, private readonly string $courseId, private readonly int $attempt) {}

    public static function for(string $courseId, int $attempt): void
    {
        $context = app(TenantContext::class);
        dispatch(new self((string) $context->tenantId(), (string) $context->userId(), $courseId, $attempt))->delay(20 * $attempt)->afterCommit();
    }

    public function handle(TenantContext $context, PublishChanges $publish): void
    {
        $context->runForTenant($this->tenantId, function () use ($context, $publish): void {
            $context->setActor($this->personId, 'TEACHER');
            $publish($this->courseId, $this->attempt);
        });
    }
}
