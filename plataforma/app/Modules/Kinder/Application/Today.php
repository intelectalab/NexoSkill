<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Application;

use App\Modules\Agenda\Application\Contracts\StudentAttendance;
use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use Illuminate\Support\Facades\DB;

/** El jardín hoy: quién vino, qué falta mandar y a quién acompañar. La maestra ve sus aulas; la dirección, todas. */
final readonly class Today
{
    private const int SHOWN = 6;

    public function __construct(private ChildClassrooms $levels, private CourseStanding $standing, private CourseDirectory $courses, private StudentDirectory $people, private StudentAttendance $attendance) {}

    /** @return array<string, mixed> */
    public function show(): array
    {
        $day = now()->setTimezone((string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima'))->toDateString();
        $courses = $this->levels->kinderOf(array_keys($this->standing->followed()));
        $rooms = $this->levels->rooms();
        $children = $games = [];
        $finished = $assigned = 0;
        foreach ($courses as $course) {
            foreach ($this->standing->of($course) as $child) {
                $children[$child['student_id']] = true;
                $finished += $child['finished'];
                $assigned += $child['required'];
                $games[$course] = $child['required'];
            }
        }
        foreach ($rooms as $room) {
            $children += array_fill_keys($room['children'], true);
        }
        $marks = array_intersect_key($this->attendance->marked($courses, $day), $children);
        $came = array_filter($marks, fn (bool $here): bool => $here);
        $told = DB::table('day_notes as n')->join('day_sheets as s', fn ($j) => $j->on('s.course_id', '=', 'n.course_id')->on('s.day', '=', 'n.day'))
            ->whereIn('n.course_id', $courses)->where('n.day', $day)->whereNotNull('s.sent_at')->pluck('n.student_id')->flip()->all();
        $teachers = $this->courses->teachers($courses);
        $help = $this->help($courses, $children);
        $names = array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $this->people->describe(array_values(array_unique([...array_keys($teachers), ...array_keys($help)]))));

        return [
            'children' => count($children), 'present' => count($came), 'unmarked' => count(array_diff_key($children, $marks)),
            // A quien faltó no se le manda agenda
            'untold' => count(array_diff_key($children, $told, array_diff_key($marks, $came))),
            'games' => ['assigned' => array_sum($games), 'percent' => $assigned === 0 ? null : (int) round(100 * $finished / $assigned)],
            // Con un solo curso se abre ese; con varios, la lista
            'course_id' => count($courses) === 1 ? $courses[0] : null,
            'rooms' => array_map(fn (array $room): array => [
                'id' => $room['id'], 'name' => $room['name'], 'children' => count($room['children']), 'present' => count(array_intersect_key(array_flip($room['children']), $came)),
                'teachers' => array_map(fn (string $id): string => $names[$id] ?? '', array_keys(array_filter($teachers, fn (array $theirs): bool => array_intersect($theirs, $room['courses']) !== []))),
            ], $rooms),
            'help' => array_map(fn (string $id): array => ['id' => $id, 'name' => $names[$id] ?? '', 'areas' => $help[$id]], array_slice(array_keys($help), 0, self::SHOWN)),
            'more_help' => max(0, count($help) - self::SHOWN),
        ];
    }

    /**
     * Quienes tienen algún área en inicio.
     *
     * @param  list<string>  $courses
     * @param  array<string, true>  $children
     * @return array<string, list<string>>
     */
    private function help(array $courses, array $children): array
    {
        $help = [];
        foreach (DB::table('area_progress')->whereIn('course_id', $courses)->orderByDesc('updated_at')->get(['student_id', 'levels']) as $row) {
            /** @var array<string, string> $levels */
            $levels = json_decode($row->levels, true, flags: JSON_THROW_ON_ERROR);
            $low = array_keys(array_filter($levels, fn (string $level): bool => $level === 'START'));
            if ($low !== [] && isset($children[$row->student_id])) {
                $help[$row->student_id] = array_values(array_unique([...$help[$row->student_id] ?? [], ...$low]));
            }
        }

        return $help;
    }
}
