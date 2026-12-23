<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Reparte un anuncio. Puede ser para miles de personas: no lo hace la petición de quien lo escribe. */
final class SendAnnouncement implements ShouldQueue
{
    use Queueable;

    public function __construct(private readonly string $tenantId, private readonly string $id) {}

    public static function key(string $id): string
    {
        return "announcement:$id";
    }

    public function handle(TenantContext $context, Notifier $notifier, CourseDirectory $courses, StudentDirectory $people): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(function () use ($notifier, $courses, $people): void {
            $a = DB::table('announcements')->where('id', $this->id)->first();
            if ($a === null) {
                return;
            }
            $to = match (true) {
                $a->course_id !== null => $courses->students($a->course_id),
                $a->audience === 'STUDENTS' => $people->withRole('STUDENT'),
                $a->audience === 'TEACHERS' => $people->withRole('TEACHER'),
                $a->audience === 'PARENTS' => $people->withRole('PARENT'),
                default => [...$people->withRole('STUDENT'), ...$people->withRole('TEACHER'), ...$people->withRole('PARENT')],
            };
            $notifier->send(array_values(array_diff($to, [$a->author_id])), 'ANNOUNCEMENT', $a->title, Str::limit($a->body, 600), '/anuncios', self::key($a->id), $a->by_email);
        }));
    }
}
