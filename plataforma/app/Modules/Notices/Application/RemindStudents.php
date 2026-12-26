<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Modules\Assessment\Application\Contracts\PersonalDates;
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

/** Avisa lo que vence mañana y, si la institución lo encendió, escribe a quien dejó de entrar. Correr dos veces no avisa dos veces. */
final class RemindStudents implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    private const int AWAY_DAYS = 10;

    /** Si un día no corrió, los siguientes alcanzan. Quien falta desde hace meses no recibe nada al encenderlo. */
    private const int AWAY_MARGIN = 3;

    private const int NAMED = 3;

    public int $timeout = 600;

    public int $tries = 1;

    public int $uniqueFor = 1200;

    public function handle(TenantContext $context, CourseStanding $standing, StudentDirectory $people, Notifier $notifier, AutomaticMails $mails, PersonalDates $dates): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(function () use ($standing, $people, $notifier, $mails, $dates): void {
                    $now = now()->setTimezone((string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima'));
                    $this->due($now, $standing, $notifier, $dates);
                    $mails->isEnabled(AutomaticMail::Missed) && $this->missed($now, $standing, $people, $notifier);
                }));
            } catch (Throwable $e) {
                // Una institución que falla no detiene a las demás
                report($e);
            }
        }
    }

    /** Un solo aviso por persona, aunque mañana le venzan varias. */
    private function due(Carbon $now, CourseStanding $standing, Notifier $notifier, PersonalDates $dates): void
    {
        [$from, $to] = [$now->copy()->addDay()->startOfDay(), $now->copy()->addDays(2)->startOfDay()];
        $tomorrow = fn (?string $at): bool => $at !== null && Carbon::parse($at)->betweenIncluded($from, $to->copy()->subSecond());
        /** @var array<string, list<array{course_id: string, id: string, title: string}>> $items */
        $items = [];
        $all = array_values(array_filter($standing->items(array_keys($standing->published())), fn (array $i): bool => $i['type'] !== 'LIVE'));
        // Quien tiene más plazo recibe el aviso el día antes del suyo, no del de todos
        $own = $dates->extended(array_column(array_filter($all, fn (array $i): bool => ($i['due_at'] ?? $i['closes_at']) !== null), 'id'));
        $general = [];
        foreach ($all as $item) {
            $general[$item['id']] = $item['due_at'] ?? $item['closes_at'];
            if ($tomorrow($general[$item['id']]) || array_filter($own[$item['id']] ?? [], $tomorrow) !== []) {
                $items[$item['course_id']][] = ['course_id' => $item['course_id'], 'id' => $item['id'], 'title' => $item['title']];
            }
        }
        $waiting = [];
        foreach ($items as $course => $list) {
            foreach ($standing->of($course) as $student) {
                foreach ($list as $item) {
                    in_array($item['id'], $student['done'], true) || ! $tomorrow($dates->later($general[$item['id']], $own[$item['id']][$student['student_id']] ?? null)) || $waiting[$student['student_id']][] = $item;
                }
            }
        }
        $day = $from->toDateString();
        $same = [];
        foreach ($waiting as $student => $list) {
            $same[implode(',', array_column($list, 'id'))]['items'] = $list;
            $same[implode(',', array_column($list, 'id'))]['people'][] = $student;
        }
        foreach ($same as ['items' => $list, 'people' => $students]) {
            $names = self::join(array_map(fn (array $i): string => "«{$i['title']}»", $list));
            $path = count($list) === 1 ? "/cursos/{$list[0]['course_id']}/{$list[0]['id']}" : '/calendario';
            $notifier->send($students, 'REMINDER', "Mañana vence: $names", 'Entra y complétala a tiempo.', $path, "due:$day", mail: AutomaticMail::Due, values: ['actividad' => self::join(array_column($list, 'title'))]);
        }
    }

    private function missed(Carbon $now, CourseStanding $standing, StudentDirectory $people, Notifier $notifier): void
    {
        $last = $now->copy()->subDays(self::AWAY_DAYS)->endOfDay();
        $first = $last->copy()->subDays(self::AWAY_MARGIN)->startOfDay();
        $away = array_filter($people->lastSeen($people->withRole('STUDENT')), fn (?string $at): bool => $at !== null && Carbon::parse($at)->betweenIncluded($first, $last));
        if ($away === []) {
            return;
        }
        $courses = [];
        foreach ($standing->published() as $id => $title) {
            foreach ($standing->of($id) as $s) {
                // De varios sin terminar, el último en el que entró
                if (isset($away[$s['student_id']]) && $s['required'] > 0 && $s['finished'] < $s['required'] && $s['enrolled_at'] > ($courses[$s['student_id']]['at'] ?? '')) {
                    $courses[$s['student_id']] = ['id' => $id, 'title' => $title, 'at' => $s['enrolled_at']];
                }
            }
        }
        foreach ($courses as $student => $course) {
            $notifier->send([$student], 'REMINDER', "«{$course['title']}» sigue aquí", 'Te quedaste a mitad de camino. Retoma donde lo dejaste.', "/cursos/{$course['id']}",
                'missed:'.Carbon::parse($away[$student])->toDateString(), mail: AutomaticMail::Missed, values: ['curso' => $course['title']]);
        }
    }

    /** @param list<string> $names */
    private static function join(array $names): string
    {
        $more = count($names) - self::NAMED;
        if ($more > 0) {
            return implode(', ', array_slice($names, 0, self::NAMED))." y $more más";
        }
        $last = array_pop($names);

        return $names === [] ? (string) $last : implode(', ', $names)." y $last";
    }
}
