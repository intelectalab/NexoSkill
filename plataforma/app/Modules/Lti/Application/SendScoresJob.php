<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Las notas de un alumno en un curso, a los Moodle desde los que entró. */
final class SendScoresJob implements ShouldQueue
{
    use Queueable;

    public int $timeout = 50;

    // Los reintentos los lleva cada nota, con su propia espera
    public int $tries = 1;

    public function __construct(private readonly string $tenantId, private readonly string $courseId, private readonly string $studentId) {}

    public function handle(TenantContext $context, SendScores $scores): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(fn () => $scores->send($this->courseId, $this->studentId)));
    }
}
