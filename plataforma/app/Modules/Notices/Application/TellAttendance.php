<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Avisa a la familia después de que el alumno marcó. Repetirlo no avisa dos veces. */
final class TellAttendance implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public int $backoff = 30;

    /**
     * @param  list<string>  $studentIds
     * @param  string|null  $arrivedAt  null: la lista cerró y no marcaron
     */
    public function __construct(private readonly string $tenantId, private readonly string $courseId, private readonly string $sheetId, private readonly array $studentIds, private readonly ?string $arrivedAt) {}

    public function handle(TenantContext $context, AttendanceNews $news): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(fn () => $this->arrivedAt === null
            ? $news->tellAbsence($this->courseId, $this->sheetId, $this->studentIds)
            : $news->tellArrival($this->courseId, $this->sheetId, $this->studentIds[0], $this->arrivedAt)));
    }
}
