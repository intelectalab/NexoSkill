<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\MockExams\Application\Contracts\MockDates;
use App\Modules\Participation\Application\Contracts\LiveClasses;
use App\Shared\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Junta al momento lo que tiene fecha: cierres, plazos, clases y lo escrito a mano. No guarda copias,
 * así que cambiar una fecha en el curso la cambia aquí.
 */
final readonly class Calendar
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private CourseStanding $standing, private LiveClasses $classes, private MockDates $mocks) {}

    /** @return list<array<string, mixed>> por hora */
    public function between(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $courses = $this->myCourses();
        $ids = array_keys($courses);
        $items = array_column($this->standing->items($ids), null, 'id');
        $done = $this->done($ids);
        $entries = [];
        $add = function (string $kind, string $at, string $id, string $title, ?string $course, array $more = []) use (&$entries, $from, $to, $courses): void {
            $when = CarbonImmutable::parse($at);
            if ($when >= $from && $when < $to) {
                $entries[] = ['id' => "$kind:$id", 'kind' => $kind, 'at' => $when->toIso8601String(), 'title' => $title, 'course' => $course === null ? null : ['id' => $course, 'title' => $courses[$course] ?? ''],
                    'minutes' => null, 'path' => null, 'url' => null, 'done' => false, 'cancelled' => false, 'event' => null, ...$more];
            }
        };

        foreach ($items as $id => $item) {
            if ($item['type'] === 'LIVE') {
                continue; // La clase tiene su propia hora
            }
            $more = ['path' => $this->path($item['course_id'], $id), 'done' => isset($done[$id])];
            // El plazo de una tarea y el cierre de lo demás: es lo mismo para quien tiene que entregar
            foreach (['OPENS' => $item['opens_at'], 'CLOSES' => $item['closes_at'], 'DUE' => $item['due_at']] as $kind => $at) {
                if ($at !== null) {
                    $add($kind, $at, $id, $item['title'], $item['course_id'], $more);
                }
            }
        }
        foreach ($this->classes->of($ids) as $class) {
            if (isset($items[$class['item_id']])) {
                $add('CLASS', $class['starts_at'], $class['item_id'], $items[$class['item_id']]['title'], $class['course_id'],
                    ['minutes' => $class['minutes'], 'cancelled' => $class['cancelled'], 'path' => "/cursos/{$class['course_id']}/{$class['item_id']}", 'done' => isset($done[$class['item_id']])]);
            }
        }
        foreach ($this->mocks->dated() as $mock) {
            foreach (['OPENS' => $mock['opens_at'], 'CLOSES' => $mock['closes_at']] as $kind => $at) {
                if ($at !== null) {
                    $add($kind, $at, $mock['id'], $mock['title'], isset($courses[$mock['course_id']]) ? $mock['course_id'] : null, ['path' => "/cursos/{$mock['course_id']}/".($this->person->role() === 'STUDENT' ? 'simulacros' : 'evaluaciones'), 'done' => $mock['done']]);
                }
            }
        }
        $me = $this->person->id();
        $events = DB::table('calendar_events')->where('starts_at', '>=', $from)->where('starts_at', '<', $to)
            // La base deja al personal ver los eventos de todos los cursos; aquí, solo los suyos
            ->when(! $this->person->isAdministrator(), fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereNull('course_id')->orWhereIn('course_id', $ids)))->get();
        foreach ($events as $e) {
            $add('EVENT', $e->starts_at, $e->id, $e->title, $e->course_id, ['minutes' => $e->duration_minutes, 'url' => $e->url,
                'event' => ['id' => $e->id, 'audience' => $e->audience, 'editable' => $e->created_by === $me || ($this->person->isAdministrator() && $e->audience !== 'PERSONAL')]]);
        }
        usort($entries, fn (array $a, array $b): int => [CarbonImmutable::parse($a['at'])->getTimestamp(), $a['title']] <=> [CarbonImmutable::parse($b['at'])->getTimestamp(), $b['title']]);

        return $entries;
    }

    /** @param array{title: string, starts_at: CarbonImmutable, duration_minutes: int, url: string|null, audience: string, course_id: string|null} $event */
    public function save(?string $id, array $event): void
    {
        $allowed = match ($this->person->role()) {
            'STUDENT' => ['PERSONAL'],
            'TEACHER' => ['PERSONAL', 'COURSE'],
            default => ['PERSONAL', 'COURSE', 'STAFF', 'ALL'],
        };
        abort_unless(in_array($event['audience'], $allowed, true), 403, 'No puedes poner un evento para esas personas.');
        if ($event['course_id'] !== null) {
            $this->courses->authorize($event['course_id']);
        }
        if ($id === null) {
            DB::table('calendar_events')->insert([...$event, 'tenant_id' => $this->context->tenantId(), 'created_by' => $this->person->id()]);

            return;
        }
        $this->editable($id)->update($event);
    }

    public function remove(string $id): void
    {
        $this->editable($id)->delete();
    }

    private function editable(string $id): Builder
    {
        $row = DB::table('calendar_events')->where('id', $id)->first(['created_by', 'audience']) ?? abort(404);
        abort_unless($row->created_by === $this->person->id() || ($this->person->isAdministrator() && $row->audience !== 'PERSONAL'), 403, 'Este evento lo puso otra persona.');

        return DB::table('calendar_events')->where('id', $id);
    }

    /** @return array<string, string> */
    private function myCourses(): array
    {
        return $this->person->role() === 'STUDENT' ? $this->courses->attended($this->person->id()) : $this->standing->followed();
    }

    /** Un alumno abre la actividad; quien enseña, su curso: en el editor está la fecha. */
    private function path(string $course, string $item): string
    {
        return $this->person->role() === 'STUDENT' ? "/cursos/$course/$item" : "/cursos/$course";
    }

    /**
     * @param  list<string>  $courses
     * @return array<string, true>
     */
    private function done(array $courses): array
    {
        if ($this->person->role() !== 'STUDENT') {
            return [];
        }
        $done = [];
        foreach ($courses as $course) {
            $done += array_fill_keys($this->standing->of($course, $this->person->id())[0]['done'] ?? [], true);
        }

        return $done;
    }
}
