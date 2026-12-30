<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

/** Muestra los cursos ocultos que llegaron a su fecha, a nombre de quien los programó. Correr dos veces no repite nada. */
final class PublishScheduled implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 300;

    public int $tries = 1;

    public int $uniqueFor = 600;

    public function handle(TenantContext $context, PublishCourse $publish): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            $context->runForTenant($tenant->id, function () use ($context, $publish): void {
                $due = $context->elevate(fn () => DB::table('courses')->where('publish_at', '<=', now())->where('status', '<>', 'ARCHIVED')->get(['id', 'publish_by']));
                foreach ($due as $course) {
                    $context->setActor((string) $course->publish_by, 'TEACHER');
                    try {
                        $publish((string) $course->id);
                    } catch (ValidationException $e) {
                        // Queda escrito en el curso: quien lo programó lo ve al entrar
                        $this->giveUp((string) $course->id, implode(' ', $e->errors()['publish'] ?? [$e->getMessage()]));
                    } catch (Throwable $e) {
                        report($e);
                        $this->giveUp((string) $course->id, 'Ocurrió un problema al mostrarlo. Muéstralo a mano.');
                    }
                }
            });
        }
    }

    private function giveUp(string $courseId, string $why): void
    {
        DB::table('courses')->where('id', $courseId)->update(['publish_at' => null, 'publish_by' => null, 'publish_problem' => mb_substr($why, 0, 500)]);
    }
}
