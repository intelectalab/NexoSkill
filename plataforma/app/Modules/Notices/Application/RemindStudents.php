<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Courses\Application\Contracts\CourseItems;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Notices\Domain\AutomaticMail;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Throwable;

/** A quien dejó un curso a su ritmo le dice con qué seguir y, si la institución lo encendió, escribe a quien dejó de entrar. Correr dos veces no avisa dos veces. */
final class RemindStudents implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    private const int PATH_DAYS = 7;

    private const int AWAY_DAYS = 10;

    /** Si un día no corrió, los siguientes alcanzan. Quien falta desde hace meses no recibe nada al encenderlo. */
    private const int AWAY_MARGIN = 3;

    public int $timeout = 600;

    public int $tries = 1;

    public int $uniqueFor = 1200;

    public function handle(TenantContext $context, CourseStanding $standing, StudentDirectory $people, Notifier $notifier, AutomaticMails $mails, CourseItems $items, ReminderRules $rules): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(function () use ($standing, $people, $notifier, $mails, $items, $rules): void {
                    $now = now()->setTimezone((string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima'));
                    $rules->reader()(null, 'PATH') === [] || $this->path($now, $standing, $items, $people, $notifier);
                    $mails->isEnabled(AutomaticMail::Missed) && $this->missed($now, $standing, $people, $notifier);
                }));
            } catch (Throwable $e) {
                // Una institución que falla no detiene a las demás
                report($e);
            }
        }
    }

    /** A quien dejó un curso a su ritmo, dónde quedó y con qué seguir. Uno solo por ausencia; después, silencio. */
    private function path(Carbon $now, CourseStanding $standing, CourseItems $items, StudentDirectory $people, Notifier $notifier): void
    {
        $own = array_filter($standing->about(array_map(strval(...), array_keys($standing->published()))), fn (array $c): bool => $c['mode'] === 'SELF');
        foreach ($this->left($now, self::PATH_DAYS, array_keys($own), $standing, $people) as $student => $course) {
            $next = $items->nextFor($student, $course['id']);
            if ($next !== null) {
                $notifier->send([$student], 'REMINDER', "Sigue con «{$course['title']}»", ($course['percent'] === 0 ? 'Todavía no empiezas.' : "Vas en {$course['percent']} %.")." Lo que sigue es «{$next['title']}».",
                    "/cursos/{$course['id']}/{$next['id']}", "path:{$course['id']}:{$course['seen']}", action: $course['percent'] === 0 ? 'Empezar' : 'Continuar');
            }
        }
    }

    /** Los de un curso a su ritmo ya recibieron el suyo. */
    private function missed(Carbon $now, CourseStanding $standing, StudentDirectory $people, Notifier $notifier): void
    {
        $guided = array_filter($standing->about(array_map(strval(...), array_keys($standing->published()))), fn (array $c): bool => $c['mode'] !== 'SELF');
        foreach ($this->left($now, self::AWAY_DAYS, array_keys($guided), $standing, $people) as $student => $course) {
            $notifier->send([$student], 'REMINDER', "«{$course['title']}» sigue aquí", 'Te quedaste a mitad de camino. Retoma donde lo dejaste.', "/cursos/{$course['id']}", "missed:{$course['seen']}", mail: AutomaticMail::Missed, values: ['curso' => $course['title']]);
        }
    }

    /**
     * Quienes no entran hace esos días y tienen uno de esos cursos sin terminar.
     *
     * @param  list<array-key>  $courseIds
     * @return array<string, array{id: string, title: string, percent: int, at: string, seen: string}> por alumno. De varios, el último en el que entró
     */
    private function left(Carbon $now, int $days, array $courseIds, CourseStanding $standing, StudentDirectory $people): array
    {
        $last = $now->copy()->subDays($days)->endOfDay();
        $first = $last->copy()->subDays(self::AWAY_MARGIN)->startOfDay();
        $away = $courseIds === [] ? [] : array_filter($people->lastSeen($people->withRole('STUDENT')), fn (?string $at): bool => $at !== null && Carbon::parse($at)->betweenIncluded($first, $last));
        if ($away === []) {
            return [];
        }
        $courses = [];
        $titles = $standing->published();
        foreach ($courseIds as $id) {
            foreach ($standing->of((string) $id) as $s) {
                if (isset($away[$s['student_id']]) && $s['required'] > 0 && $s['finished'] < $s['required'] && $s['enrolled_at'] > ($courses[$s['student_id']]['at'] ?? '')) {
                    $courses[$s['student_id']] = ['id' => (string) $id, 'title' => $titles[$id] ?? '', 'percent' => $s['percent'], 'at' => $s['enrolled_at'], 'seen' => Carbon::parse($away[$s['student_id']])->toDateString()];
                }
            }
        }

        return $courses;
    }
}
