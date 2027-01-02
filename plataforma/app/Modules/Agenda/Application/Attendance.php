<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Agenda\Application\Contracts\StudentAttendance;
use App\Modules\Agenda\Domain\Events\AttendanceChanged;
use App\Modules\Agenda\Domain\Events\StudentArrived;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Participation\Application\Contracts\LiveClasses;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** La asistencia de un curso. La confirma el docente: haber abierto la sala solo le adelanta el trabajo. */
final readonly class Attendance implements StudentAttendance
{
    /** Quien abre la sala después de estos minutos se sugiere como «tarde». */
    private const int LATE_AFTER = 10;

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private CourseStanding $standing, private LiveClasses $classes, private StudentDirectory $people, private Excuses $excuses, private Sessions $sessions, private RoomCode $codes) {}

    /** @return array<string, mixed> las listas pasadas, cómo va cada alumno y las clases en vivo sin lista */
    public function ofCourse(string $courseId): array
    {
        $this->courses->authorize($courseId);
        $marks = DB::table('attendance_marks')->where('course_id', $courseId)->get(['sheet_id', 'student_id', 'status', 'via']);
        $sheets = DB::table('attendance_sheets')->where('course_id', $courseId)->orderByDesc('held_on')->orderByDesc('created_at')->get(['id', 'held_on', 'title', 'activity_id', 'mode', 'opens_at', 'closes_at', 'late_after', 'closed_at']);
        $items = array_column($this->standing->items([$courseId]), null, 'id');
        $bySheet = $marks->groupBy('sheet_id');
        $byStudent = $marks->groupBy('student_id');
        $taken = $sheets->pluck('activity_id')->filter()->flip();
        $zone = LocalTime::zone();

        return [
            'sheets' => array_values($sheets->map(fn (stdClass $s): array => ['id' => $s->id, 'date' => $s->held_on, 'title' => $s->title, 'item_id' => $s->activity_id,
                'session' => Sessions::describe($s, $zone), 'day_fixed' => self::fixed($bySheet->get($s->id, new Collection)), 'counts' => self::count($bySheet->get($s->id, new Collection))])->all()),
            'students' => $this->named($this->courses->students($courseId), fn (string $id): array => ['counts' => self::count($byStudent->get($id, new Collection))]),
            'excuses' => $this->excuses->waiting($courseId),
            'classes' => array_values(array_map(fn (array $c): array => ['item_id' => $c['item_id'], 'title' => $items[$c['item_id']]['title'], 'at' => $c['starts_at']],
                array_filter($this->classes->of([$courseId]), fn (array $c): bool => ! $c['cancelled'] && isset($items[$c['item_id']]) && ! $taken->has($c['item_id']) && Carbon::parse($c['starts_at'])->isPast()))),
        ];
    }

    /** @return array<string, mixed> una lista guardada */
    public function sheet(string $sheetId): array
    {
        $sheet = DB::table('attendance_sheets')->where('id', $sheetId)->first() ?? abort(404);
        $this->courses->authorize($sheet->course_id);
        $marks = DB::table('attendance_marks')->where('sheet_id', $sheetId)->get()->keyBy('student_id');
        /** @var list<string> $marked */
        $marked = $marks->keys()->all();
        $joined = $sheet->activity_id === null ? [] : $this->classes->joined($sheet->activity_id);

        $session = Sessions::describe($sheet, LocalTime::zone());
        // La que pasa el docente, o la que cerró sin que nadie marcara, se abre como siempre: todos «asistió» hasta que él diga otra cosa
        $first = $session !== null && $marked === [] && ($sheet->mode === 'TEACHER' || ($session['state'] === 'ENDED' && $this->sessions->isShown($sheet->course_id, $sheet->activity_id))) ? 'PRESENT' : null;

        return ['id' => $sheet->id, 'date' => $sheet->held_on, 'title' => $sheet->title, 'item_id' => $sheet->activity_id, 'session' => $session, 'untouched' => $marked === [], 'day_fixed' => self::fixed($marks),
            // Quien se matriculó después no tiene marca; quien salió del curso conserva la suya
            'students' => $this->named([...($session === null ? $this->courses->students($sheet->course_id) : $this->sessions->expected($sheet->course_id, $sheet->activity_id)), ...$marked], fn (string $id): array => [
                'status' => $marks[$id]->status ?? $first, 'reason' => $marks[$id]->reason ?? '', 'joined_at' => $joined[$id] ?? null])];
    }

    /**
     * Con alguien marcado, la sesión ya no cambia de día. Las faltas que puso el servidor no cuentan: se rehacen al cerrar.
     *
     * @param  Collection<array-key, stdClass>  $marks
     */
    private static function fixed(Collection $marks): bool
    {
        return $marks->contains(fn (stdClass $m): bool => $m->via !== 'AUTO');
    }

    /** @return array<string, mixed> una lista nueva; la de una clase en vivo llega con una sugerencia */
    public function blank(string $courseId, ?string $itemId): array
    {
        $this->courses->authorize($courseId);
        $class = $itemId === null ? null : (array_column($this->classes->of([$courseId]), null, 'item_id')[$itemId] ?? abort(404));
        $joined = $itemId === null ? [] : $this->classes->joined($itemId);
        $title = $itemId === null ? null : $this->courses->items([$itemId])[$itemId]['title'] ?? null;
        $seen = $itemId === null ? [] : array_column($this->standing->items([$courseId]), null, 'id');

        return ['id' => null, 'date' => ($class === null ? now() : Carbon::parse($class['starts_at']))->setTimezone(LocalTime::zone())->toDateString(), 'title' => $title, 'item_id' => $itemId, 'session' => null,
            // Una clase que es solo de una sección no se le pide a los demás
            'students' => $this->named($this->standing->among($seen[$itemId ?? '']['groups'] ?? null, $this->courses->students($courseId)), function (string $id) use ($class, $joined): array {
                $at = $joined[$id] ?? null;

                return ['status' => match (true) {
                    $class === null => 'PRESENT',
                    $at === null => 'ABSENT',
                    Carbon::parse($at)->gt(Carbon::parse($class['starts_at'])->addMinutes(self::LATE_AFTER)) => 'LATE',
                    default => 'PRESENT',
                }, 'reason' => '', 'joined_at' => $at];
            })];
    }

    /** @param list<array{student_id: string, status: string, reason: string|null}> $marks */
    public function save(string $courseId, ?string $sheetId, string $date, ?string $title, ?string $itemId, array $marks): void
    {
        $this->courses->authorize($courseId);
        $known = $this->courses->students($courseId);
        DB::transaction(function () use ($courseId, $sheetId, $date, $title, $itemId, $marks, $known): void {
            if ($sheetId === null) {
                if ($itemId !== null) {
                    abort_unless(in_array($itemId, array_column($this->classes->of([$courseId]), 'item_id'), true), 404);
                    if (DB::table('attendance_sheets')->where('activity_id', $itemId)->exists()) {
                        throw ValidationException::withMessages(['date' => 'Ya pasaste lista en esta clase. Ábrela para cambiarla.']);
                    }
                }
                $sheetId = (string) Str::uuid();
                DB::table('attendance_sheets')->insert(['id' => $sheetId, 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'held_on' => $date, 'title' => $title, 'activity_id' => $itemId, 'taken_by' => $this->context->userId()]);
            } else {
                $sheet = DB::table('attendance_sheets')->where('id', $sheetId)->where('course_id', $courseId)->lockForUpdate()->first(['held_on', 'opens_at']) ?? abort(404);
                // El día de una sesión con hora se cambia en su horario, no aquí
                $date = $sheet->opens_at === null ? $date : $sheet->held_on;
                DB::table('attendance_sheets')->where('id', $sheetId)->update(['held_on' => $date, 'title' => $title, 'taken_by' => $this->context->userId()]);
                $known = [...$known, ...DB::table('attendance_marks')->where('sheet_id', $sheetId)->pluck('student_id')->all()];
            }
            $this->write($courseId, $sheetId, $date === LocalTime::today(), array_values(array_filter($marks, fn (array $m): bool => in_array($m['student_id'], $known, true))));
        });
    }

    /**
     * Solo lo que el docente cambió pasa a ser suyo: lo demás conserva quién lo marcó y cuándo.
     *
     * @param  list<array{student_id: string, status: string, reason: string|null}>  $marks
     */
    private function write(string $courseId, string $sheetId, bool $today, array $marks): void
    {
        $before = DB::table('attendance_marks')->where('sheet_id', $sheetId)->get(['student_id', 'status', 'reason'])->keyBy('student_id');
        $changed = array_values(array_filter($marks, fn (array $m): bool => ! $before->has($m['student_id']) || $before[$m['student_id']]->status !== $m['status'] || $before[$m['student_id']]->reason !== $m['reason']));
        $now = now();
        DB::table('attendance_marks')->upsert(array_map(fn (array $m): array => [...$m, 'via' => 'TEACHER', 'marked_at' => $now, 'tenant_id' => $this->context->tenantId(), 'sheet_id' => $sheetId, 'course_id' => $courseId], $changed),
            ['tenant_id', 'sheet_id', 'student_id'], ['status', 'reason', 'via', 'marked_at']);
        DB::afterCommit(fn () => event(new AttendanceChanged($courseId)));
        if (! $today) {
            return;
        }
        $came = ['PRESENT', 'LATE'];
        $arrived = array_filter($changed, fn (array $m): bool => in_array($m['status'], $came, true) && ! in_array($before[$m['student_id']]->status ?? null, $came, true));
        DB::afterCommit(function () use ($arrived, $courseId, $sheetId, $now): void {
            foreach ($arrived as $m) {
                event(new StudentArrived($courseId, $sheetId, $m['student_id'], $now->toIso8601String(), $m['status'] === 'LATE'));
            }
        });
        Sessions::announce($courseId, $sheetId);
    }

    /** @return array<string, mixed> lo que se proyecta en el salón */
    public function screen(string $sheetId): array
    {
        $sheet = DB::table('attendance_sheets')->where('id', $sheetId)->where('mode', 'ROOM')->first() ?? abort(404);
        $this->courses->authorize($sheet->course_id);
        $session = Sessions::describe($sheet, LocalTime::zone());

        return ['title' => $this->courses->titles([$sheet->course_id])[$sheet->course_id] ?? '', 'session' => $session, ...($session !== null && $session['state'] === 'OPEN' ? $this->codes->now($sheetId) : ['code' => null, 'seconds' => 0]),
            'marked' => DB::table('attendance_marks')->where('sheet_id', $sheetId)->whereIn('status', ['PRESENT', 'LATE'])->count(), 'total' => count($this->sessions->expected($sheet->course_id, $sheet->activity_id))];
    }

    /** @return string el curso */
    public function remove(string $sheetId): string
    {
        $course = DB::table('attendance_sheets')->where('id', $sheetId)->value('course_id') ?? abort(404);
        $this->courses->authorize($course);
        DB::table('attendance_sheets')->where('id', $sheetId)->delete();
        event(new AttendanceChanged($course));

        return $course;
    }

    /** @return array<string, mixed> la asistencia de un alumno en su curso */
    public function mine(string $studentId, string $courseId): array
    {
        abort_unless(isset($this->courses->attended($studentId)[$courseId]), 404);
        $rows = DB::table('attendance_marks as m')->join('attendance_sheets as s', 's.id', '=', 'm.sheet_id')->where('m.course_id', $courseId)->where('m.student_id', $studentId)
            ->orderByDesc('s.held_on')->orderByDesc('s.created_at')->get(['s.id', 's.held_on', 's.title', 'm.status', 'm.reason']);

        return ['counts' => self::count($rows), 'days' => array_values($rows->map(fn (stdClass $r): array => ['id' => $r->id, 'date' => $r->held_on, 'title' => $r->title, 'status' => $r->status, 'reason' => $r->reason])->all())];
    }

    public function of(string $studentId, array $courseIds): array
    {
        $rows = DB::table('attendance_marks as m')->join('attendance_sheets as s', 's.id', '=', 'm.sheet_id')
            ->leftJoin('absence_excuses as e', fn ($j) => $j->on('e.sheet_id', '=', 'm.sheet_id')->on('e.student_id', '=', 'm.student_id'))->where('m.student_id', $studentId)->whereIn('m.course_id', $courseIds)
            ->orderByDesc('s.held_on')->orderByDesc('s.created_at')->get(['s.id', 'm.course_id', 's.held_on', 's.title', 'm.status', 'm.reason', 'e.status as excuse', 'e.reason as why']);
        $courses = [];
        foreach ($rows->groupBy('course_id') as $id => $marks) {
            $courses[(string) $id] = self::count($marks);
        }

        return ['total' => self::count($rows), 'courses' => $courses, 'days' => array_values($rows->map(fn (stdClass $r): array => [
            'id' => $r->id, 'course_id' => $r->course_id, 'date' => $r->held_on, 'title' => $r->title, 'status' => $r->status, 'reason' => $r->reason,
            'excuse' => $r->excuse === null || $r->status !== 'ABSENT' ? null : ['status' => $r->excuse, 'reason' => $r->why]])->all())];
    }

    public function excuse(string $guardianId, string $studentId, string $sheetId, string $reason): void
    {
        $this->excuses->send($guardianId, $studentId, $sheetId, $reason);
    }

    public function absent(string $courseId, string $date): array
    {
        /** @var list<string> */
        return DB::table('attendance_marks as m')->join('attendance_sheets as s', 's.id', '=', 'm.sheet_id')->where('s.course_id', $courseId)->where('s.held_on', $date)
            ->groupBy('m.student_id')->havingRaw("bool_and(m.status in ('ABSENT','EXCUSED'))")->pluck('m.student_id')->all();
    }

    public function marked(array $courseIds, string $date): array
    {
        /** @var array<string, bool> */
        return DB::table('attendance_marks as m')->join('attendance_sheets as s', 's.id', '=', 'm.sheet_id')->whereIn('s.course_id', $courseIds)->where('s.held_on', $date)
            ->groupBy('m.student_id')->selectRaw("m.student_id, bool_or(m.status in ('PRESENT','LATE')) as here")->pluck('here', 'student_id')->all();
    }

    /**
     * «percent»: de las clases que le tocaban, a cuántas asistió. Llegar tarde es asistir; una falta justificada no cuenta.
     *
     * @param  Collection<int, stdClass>  $marks
     * @return array{PRESENT: int, LATE: int, ABSENT: int, EXCUSED: int, percent: int|null}
     */
    private static function count(Collection $marks): array
    {
        $n = $marks->countBy('status');
        [$present, $late, $absent, $excused] = [$n['PRESENT'] ?? 0, $n['LATE'] ?? 0, $n['ABSENT'] ?? 0, $n['EXCUSED'] ?? 0];
        $expected = $present + $late + $absent;

        return ['PRESENT' => $present, 'LATE' => $late, 'ABSENT' => $absent, 'EXCUSED' => $excused, 'percent' => $expected === 0 ? null : (int) round(100 * ($present + $late) / $expected)];
    }

    /**
     * @param  list<string>  $ids
     * @param  \Closure(string): array<string, mixed>  $more
     * @return list<array<string, mixed>> por apellido
     */
    private function named(array $ids, \Closure $more): array
    {
        $people = $this->people->describe(array_values(array_unique($ids)));
        uasort($people, fn (array $a, array $b): int => mb_strtolower("{$a['last_name']} {$a['first_name']}") <=> mb_strtolower("{$b['last_name']} {$b['first_name']}"));
        $list = [];
        foreach ($people as $id => $p) {
            $list[] = ['id' => $id, 'name' => "{$p['first_name']} {$p['last_name']}", ...$more($id)];
        }

        return $list;
    }
}
