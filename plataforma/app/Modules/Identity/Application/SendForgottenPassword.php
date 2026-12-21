<?php

declare(strict_types=1);

namespace App\Modules\Identity\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

final class SendForgottenPassword implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public function __construct(private readonly string $tenantId, private readonly string $email) {}

    public function handle(TenantContext $context, PersonAccess $access): void
    {
        $context->runForTenant($this->tenantId, fn () => $access->forgot($this->email));
    }
}
