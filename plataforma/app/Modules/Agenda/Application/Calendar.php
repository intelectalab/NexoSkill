<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Agenda\Application\Contracts\StudentCalendar;
use App\Modules\Assessment\Application\Contracts\PersonalDates;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Courses\Application\Contracts\DatedItems;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\MockExams\Application\Contracts\MockDates;
use App\Modules\Participation\Application\Contracts\LiveClasses;
use App\Modules\Sales\Application\Contracts\PaymentDates;
use App\Shared\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Junta al momento lo que tiene fecha: cierres, plazos, clases y lo escrito a mano. No guarda copias,
 * así que cambiar una fecha en el curso la cambia aquí.
 */
final readonly class Calendar implements StudentCalendar
{
    /** Con qué casilla se muestra u oculta cada cosa. */
    private const array GROUPS = ['OPENS' => 'DUE', 'CLOSES' => 'DUE', 'DUE' => 'DUE', 'CLASS' => 'CLASS', 'STARTS' => 'COURSE', 'ENDS' => 'COURSE', 'PAYMENT' => 'PAYMENT', 'EVENT' => 'EVENT', 'REMINDER' => 'EVENT'];

    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private CourseStanding $standing, private LiveClasses $classes, private MockDates $mocks, private DatedItems $dated, private PaymentDates $payments, private PersonalDates $dates) {}

    public function ofStudent(string $studentId, CarbonImmutable $from, CarbonImmutable $to): array
    {
        return $this->context->elevate(fn (): array => $this->between($from, $to, $studentId));
    }

    /**
     * @param  string|null  $child  de quién, cuando lo mira su familia
     * @return list<array<string, mixed>> por hora
     */
    public function between(CarbonImmutable $from, CarbonImmutable $to, ?string $child = null): array
    {
        $student = $child ?? ($this->person->role() === 'STUDENT' ? $this->person->id() : null);
        $courses = $this->myCourses($student);
        $published = array_keys($courses);
        $items = $this->standing->items($published);
        $items = array_column($student === null ? $items : $this->standing->seenBy($student, $items), null, 'id');
        // Quien enseña ve también lo que todavía no publicó: si no, crearlo aquí parecería no hacer nada
        $drafts = $student !== null ? [] : array_column($this->dated->drafts(), null, 'id');
        $courses += array_column($drafts, 'course', 'course_id');
        if ($student !== null) {
            $dues = $this->dates->dues(array_values($items), $student);
            $closes = $this->dates->closes(array_values($items), $student);
            $items = array_map(fn (array $i): array => [...$i, 'due_at' => $dues[$i['id']], 'closes_at' => $closes[$i['id']]], $items);
        }
        $items += $drafts;
        $ids = array_keys($courses);
        $done = $this->done($published, $student);
        $zone = $this->zone();
        $entries = [];
        $add = function (string $kind, string $at, string $id, string $title, ?string $course, array $more = []) use (&$entries, $from, $to, $courses, $child): void {
            $when = CarbonImmutable::parse($at);
            if ($when >= $from && $when < $to) {
                $entries[] = ['id' => "$kind:$id", 'kind' => $kind, 'at' => $when->toIso8601String(), 'title' => $title, 'course' => $course === null ? null : ['id' => $course, 'title' => $courses[$course] ?? ''],
                    'group' => self::GROUPS[$kind], 'type' => null, 'minutes' => null, 'all_day' => false, 'path' => null, 'url' => null, 'note' => null, 'done' => false, 'cancelled' => false, 'draft' => false, 'movable' => false, 'tells' => false, 'event' => null, ...$more, ...($child !== null && $kind !== 'PAYMENT' ? ['path' => null] : [])];
            }
        };
        // Lo que dura un día entero va al mediodía de la institución, para que ninguna hora lo mueva al día de al lado
        $whole = fn (string $day): string => CarbonImmutable::parse("$day 12:00", $zone)->toIso8601String();
        $edits = $student === null && $this->person->may('calendar.edit') && $this->person->may('courses.edit');
        $exams = $student === null && $this->person->may('calendar.edit') && $this->person->may('exams.manage');

        foreach ($items as $id => $item) {
            if ($item['type'] === 'LIVE') {
                continue; // La clase tiene su propia hora
            }
            $isDraft = isset($drafts[$id]);
            $more = ['path' => $this->path($item['course_id'], $id), 'done' => isset($done[$id]), 'type' => $item['type'], 'draft' => $isDraft, 'movable' => $edits, 'tells' => ! $isDraft && in_array($item['type'], ['QUIZ', 'TASK'], true),
                ...($item['type'] === 'QUIZ' ? ['group' => 'EXAM'] : [])];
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
                    ['minutes' => $class['minutes'], 'cancelled' => $class['cancelled'], 'path' => $this->path($class['course_id'], $class['item_id']), 'type' => 'LIVE', 'done' => isset($done[$class['item_id']]), 'draft' => isset($drafts[$class['item_id']]), 'movable' => $edits && ! $class['cancelled'], 'tells' => ! isset($drafts[$class['item_id']])]);
            }
        }
        foreach ($this->mocks->dated($child) as $mock) {
            foreach (['OPENS' => $mock['opens_at'], 'CLOSES' => $mock['closes_at']] as $kind => $at) {
                if ($at !== null) {
                    $add($kind, $at, $mock['id'], $mock['title'], isset($courses[$mock['course_id']]) ? $mock['course_id'] : null, ['path' => "/cursos/{$mock['course_id']}/".($this->person->role() === 'STUDENT' ? 'simulacros' : 'evaluaciones'), 'type' => 'MOCK', 'group' => 'EXAM', 'done' => $mock['done'], 'draft' => $mock['draft'], 'movable' => $exams, 'tells' => ! $mock['draft']]);
                }
            }
        }
        foreach ($this->dated->terms($published) as $term) {
            foreach (['STARTS' => $term['starts_on'], 'ENDS' => $term['ends_on']] as $kind => $day) {
                if ($day !== null) {
                    $add($kind, $whole($day), $term['id'], $courses[$term['id']], $term['id'], ['all_day' => true, 'path' => "/cursos/{$term['id']}"]);
                }
            }
        }
        foreach ($this->payments->due($from->setTimezone($zone)->toDateString(), $to->setTimezone($zone)->addDay()->toDateString(), $child) as $due) {
            $add('PAYMENT', $whole($due['day']), $due['id'], $due['title'], null, ['all_day' => true, 'path' => $due['path']]);
        }
        $me = $this->person->id();
        $mayEdit = $child === null && $this->person->may('calendar.edit');
        $events = DB::table('calendar_events')->where('starts_at', '>=', $from)->where('starts_at', '<', $to)
            // Lo que el niño anotó para sí mismo es suyo
            ->when($child !== null, fn (Builder $q) => $q->whereIn('audience', ['ALL', 'COURSE']))
            // La base deja al personal ver los eventos de todos los cursos; aquí, solo los suyos
            ->when(! $this->person->isAdministrator(), fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereNull('course_id')->orWhereIn('course_id', $ids)))->get();
        foreach ($events as $e) {
            $mine = $e->created_by === $me || ($this->person->isAdministrator() && $e->audience !== 'PERSONAL');
            $add($e->kind, $e->starts_at, $e->id, $e->title, $e->course_id, ['minutes' => $e->kind === 'EVENT' ? $e->duration_minutes : null, 'url' => $e->url, 'note' => $e->note, 'movable' => $mine && $mayEdit,
                'event' => ['id' => $e->id, 'audience' => $e->audience, 'editable' => $mine && $child === null, 'series' => $e->series_id !== null]]);
        }
        usort($entries, fn (array $a, array $b): int => [CarbonImmutable::parse($a['at'])->getTimestamp(), $a['title']] <=> [CarbonImmutable::parse($b['at'])->getTimestamp(), $b['title']]);

        return $entries;
    }

    /**
     * @param  array{kind: string, title: string, note: string|null, starts_at: CarbonImmutable, duration_minutes: int, url: string|null, audience: string, course_id: string|null}  $event
     * @param  int  $times  uno por semana, al crearlo
     */
    public function save(?string $id, array $event, int $times = 1): void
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
            $first = $event['starts_at']->setTimezone($this->zone());
            $series = $times === 1 ? null : (string) Str::uuid7();
            DB::table('calendar_events')->insert(array_map(fn (int $n): array => [...$event, 'starts_at' => $first->addWeeks($n)->utc(), 'series_id' => $series, 'tenant_id' => $this->context->tenantId(), 'created_by' => $this->person->id()], range(0, $times - 1)));

            return;
        }
        // Con otra hora, un recordatorio vuelve a avisar
        $this->editable($id)->where('starts_at', '<>', $event['starts_at'])->update(['reminded_at' => null]);
        $this->editable($id)->update($event);
    }

    /** @param bool $following también los que siguen de la misma repetición */
    public function remove(string $id, bool $following = false): void
    {
        $event = DB::table('calendar_events')->where('id', $id)->first(['series_id', 'starts_at', 'created_by']);
        $this->editable($id)->delete();
        if ($following && $event?->series_id !== null) {
            DB::table('calendar_events')->where('series_id', $event->series_id)->where('created_by', $event->created_by)->where('starts_at', '>', $event->starts_at)->delete();
        }
    }

    /** @param string $entry cuál, como lo entrega `between` */
    public function move(string $entry, CarbonImmutable $to, ?string $courseId, bool $mock): void
    {
        [$kind, $id] = [...explode(':', $entry, 2), ''];
        abort_unless(Str::isUuid($id), 404);
        if ($kind === 'EVENT' || $kind === 'REMINDER') {
            $this->editable($id)->update(['starts_at' => $to, 'reminded_at' => null]);

            return;
        }
        abort_unless(in_array($kind, ['OPENS', 'CLOSES', 'DUE', 'CLASS'], true) && $this->person->role() !== 'STUDENT', 403, 'Esa fecha no se cambia desde aquí.');
        if ($mock) {
            abort_unless($this->person->may('exams.manage') && in_array($kind, ['OPENS', 'CLOSES'], true), 403, 'Tu rol no permite cambiar simulacros.');
            $this->mocks->move($id, $kind, $to);

            return;
        }
        abort_unless($this->person->may('courses.edit'), 403, 'Tu rol no permite cambiar cursos.');
        $this->dated->move($courseId ?? abort(422), $id, $kind, $to);
    }

    private function zone(): string
    {
        $zone = DB::table('tenant_settings')->value('timezone');

        return is_string($zone) ? $zone : 'America/Lima';
    }

    private function editable(string $id): Builder
    {
        $row = DB::table('calendar_events')->where('id', $id)->first(['created_by', 'audience']) ?? abort(404);
        abort_unless($row->created_by === $this->person->id() || ($this->person->isAdministrator() && $row->audience !== 'PERSONAL'), 403, 'Este evento lo puso otra persona.');

        return DB::table('calendar_events')->where('id', $id);
    }

    /** @return array<string, string> */
    private function myCourses(?string $student): array
    {
        return $student !== null ? $this->courses->attended($student) : $this->standing->followed();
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
    private function done(array $courses, ?string $student): array
    {
        if ($student === null) {
            return [];
        }
        $done = [];
        foreach ($courses as $course) {
            $done += array_fill_keys($this->standing->of($course, $student)[0]['done'] ?? [], true);
        }

        return $done;
    }
}
