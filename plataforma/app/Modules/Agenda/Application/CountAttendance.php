<?php

declare(strict_types=1);

namespace App\Modules\Agenda\Application;

use App\Modules\Agenda\Application\Contracts\AttendanceTally;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Cuenta sobre la vista «attendance_record», que ya deja fuera las sesiones sin cerrar y lee con los permisos de quien pregunta.
 *
 * @phpstan-import-type Count from AttendanceTally
 * @phpstan-import-type Filter from AttendanceTally
 */
final readonly class CountAttendance implements AttendanceTally
{
    private const string COUNTS = "count(*) filter (where status = 'PRESENT')::int as present, count(*) filter (where status = 'LATE')::int as late, count(*) filter (where status = 'ABSENT')::int as absent, count(*) filter (where status = 'EXCUSED')::int as excused";

    /** El mismo redondeo que se muestra: nadie sale «por debajo de 70» con un 70 a la vista. */
    private const string PERCENT = 'round(100.0 * (present + late) / nullif(present + late + absent, 0))';

    public function ofCourse(string $courseId, array $studentIds): array
    {
        $found = [];
        foreach ($this->marks([$courseId], ['from' => null, 'to' => null, 'students' => $studentIds])->groupBy('student_id')->selectRaw('student_id, '.self::COUNTS)->get() as $r) {
            $found[(string) $r->student_id] = self::count($r);
        }

        return $found;
    }

    public function sheets(string $courseId): array
    {
        $sessions = $marks = [];
        foreach ($this->marks([$courseId])->orderBy('held_on')->orderBy('created_at')->orderBy('sheet_id')->get(['sheet_id', 'student_id', 'status', 'held_on', 'title']) as $m) {
            $sessions[$m->sheet_id] ??= ['id' => (string) $m->sheet_id, 'date' => (string) $m->held_on, 'title' => $m->title];
            $marks[(string) $m->student_id][(string) $m->sheet_id] = (string) $m->status;
        }

        return ['sessions' => array_values($sessions), 'marks' => $marks];
    }

    public function byCourse(array $courseIds, array $filter, int $below): array
    {
        $sessions = $this->marks($courseIds, $filter)->groupBy('course_id')->selectRaw('course_id, count(distinct sheet_id)::int as total')->pluck('total', 'course_id');
        $rows = DB::query()->fromSub($this->perStudent($courseIds, $filter), 't')->groupBy('course_id')
            ->selectRaw('course_id, sum(present)::int as present, sum(late)::int as late, sum(absent)::int as absent, sum(excused)::int as excused, count(*) filter (where enrolled and '.self::PERCENT.' < ?)::int as low', [$below])->get();
        $found = [];
        foreach ($rows as $r) {
            $found[(string) $r->course_id] = ['sessions' => (int) $sessions[$r->course_id], ...self::count($r), 'low' => (int) $r->low];
        }

        return $found;
    }

    public function low(array $courseIds, array $filter, int $below, ?int $page, int $size = 25): array
    {
        $rows = DB::query()->fromSub($this->perStudent($courseIds, $filter), 't')->where('enrolled', true)->whereRaw(self::PERCENT.' < ?', [$below]);
        $total = $rows->count();

        return ['total' => $total, 'rows' => array_values($rows->orderByRaw(self::PERCENT)->orderBy('student_id')->orderBy('course_id')->when($page !== null, fn (Builder $q) => $q->forPage((int) $page, $size))->get()
            ->map(fn (stdClass $r): array => ['student_id' => (string) $r->student_id, 'course_id' => (string) $r->course_id, ...self::count($r)])->all())];
    }

    public function byMonth(array $courseIds, array $filter): array
    {
        $found = [];
        foreach ($this->marks($courseIds, $filter)->groupByRaw("student_id, to_char(held_on, 'YYYY-MM')")->selectRaw("student_id, to_char(held_on, 'YYYY-MM') as month, ".self::COUNTS)->get() as $r) {
            $found[(string) $r->student_id][(string) $r->month] = self::count($r);
        }

        return $found;
    }

    public function people(array $courseIds): array
    {
        /** @var list<string> */
        return $this->marks($courseIds)->distinct()->pluck('student_id')->all();
    }

    /**
     * @param  list<string>  $courseIds
     * @param  Filter  $filter
     */
    private function perStudent(array $courseIds, array $filter): Builder
    {
        return $this->marks($courseIds, $filter)->groupBy('course_id', 'student_id', 'enrolled')->selectRaw('course_id, student_id, enrolled, '.self::COUNTS);
    }

    /**
     * @param  list<string>  $courseIds
     * @param  Filter  $filter
     */
    private function marks(array $courseIds, array $filter = ['from' => null, 'to' => null, 'students' => null]): Builder
    {
        return DB::table('attendance_record')->whereIn('course_id', $courseIds)
            ->when($filter['from'] !== null, fn (Builder $q) => $q->where('held_on', '>=', $filter['from']))->when($filter['to'] !== null, fn (Builder $q) => $q->where('held_on', '<=', $filter['to']))
            ->when($filter['students'] !== null, fn (Builder $q) => $q->whereIn('student_id', $filter['students'] ?? []));
    }

    /** @return Count */
    private static function count(stdClass $r): array
    {
        $expected = $r->present + $r->late + $r->absent;

        return ['present' => (int) $r->present, 'late' => (int) $r->late, 'absent' => (int) $r->absent, 'excused' => (int) $r->excused, 'percent' => $expected === 0 ? null : (int) round(100 * ($r->present + $r->late) / $expected)];
    }
}
