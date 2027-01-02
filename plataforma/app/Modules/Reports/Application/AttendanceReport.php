<?php

declare(strict_types=1);

namespace App\Modules\Reports\Application;

use App\Modules\Agenda\Application\Contracts\AttendanceTally;
use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * La asistencia junta: la de un curso sesión por sesión, la de la institución por curso y por docente, y la de cada mes para
 * pasarla a la planilla de la UGEL. Un docente mira solo los cursos que dicta.
 *
 * @phpstan-import-type Scope from Whose
 * @phpstan-import-type Count from AttendanceTally
 *
 * @phpstan-type Asked array{course: string|null, teacher: string|null, below: int}
 * @phpstan-type Place array{id: string, title: string, teachers: list<string>, sessions: int, present: int, late: int, absent: int, excused: int, percent: int|null, low: int}
 */
final readonly class AttendanceReport
{
    public const int SIZE = 25;

    public const array MARKS = ['PRESENT' => 'Asistió', 'LATE' => 'Tarde', 'ABSENT' => 'Faltó', 'EXCUSED' => 'Justificada'];

    private const array MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];

    private const array NOTHING = ['present' => 0, 'late' => 0, 'absent' => 0, 'excused' => 0, 'percent' => null];

    public function __construct(private AttendanceTally $tally, private CourseDirectory $courses, private CourseStanding $standing, private CourseResults $results, private StudentDirectory $people, private Whose $whose, private CurrentPerson $person) {}

    /**
     * Los alumnos del curso contra sus sesiones ya cerradas.
     *
     * @param  Scope  $scope
     * @return array{groups: list<array{id: string, name: string}>, graded: bool, percent: int|null, sessions: list<array{id: string, date: string, title: string|null, percent: int|null}>, people: list<array{id: string, name: string, marks: array<string, string>, present: int, late: int, absent: int, excused: int, percent: int|null, grade: string|null}>} «graded»: la asistencia cuenta para la nota
     */
    public function course(string $courseId, array $scope): array
    {
        $this->courses->authorize($courseId);
        $students = $this->whose->among($scope, $this->courses->students($courseId));
        $found = $this->tally->sheets($courseId);
        $grades = $this->results->attendance($courseId, $students);
        $marks = array_intersect_key($found['marks'], array_flip($students));

        return [
            'groups' => $this->standing->groups($courseId), 'graded' => $grades !== null, 'percent' => self::count(array_merge([], ...array_map(array_values(...), array_values($marks))))['percent'],
            'sessions' => array_map(fn (array $s): array => [...$s, 'percent' => self::count(array_column($marks, $s['id']))['percent']], $found['sessions']),
            'people' => array_map(fn (array $p): array => [...$p, 'marks' => $marks[$p['id']] ?? [], ...self::count(array_values($marks[$p['id']] ?? [])), 'grade' => $grades[$p['id']] ?? null], $this->named($students)),
        ];
    }

    /**
     * Lo que se elige arriba de la pantalla y las tres cifras.
     *
     * @param  Scope  $scope
     * @param  Asked  $asked
     * @return array<string, mixed>
     */
    public function summary(array $scope, array $asked): array
    {
        $places = $this->places($scope, $asked);
        $followed = $this->standing->followed();
        $teachers = $this->teachers(array_map(strval(...), array_keys($followed)));
        $expected = array_sum(array_column($places, 'present')) + array_sum(array_column($places, 'late')) + array_sum(array_column($places, 'absent'));

        return ['courses' => (object) $followed, 'teachers' => (object) $teachers, 'groups' => $asked['course'] === null ? [] : $this->standing->groups($asked['course']),
            'numbers' => ['percent' => $expected === 0 ? null : (int) round(100 * (array_sum(array_column($places, 'present')) + array_sum(array_column($places, 'late'))) / $expected),
                'sessions' => array_sum(array_column($places, 'sessions')), 'low' => array_sum(array_column($places, 'low'))]];
    }

    /**
     * Un renglón por alumno y curso, del que menos asiste al que más.
     *
     * @param  Scope  $scope
     * @param  Asked  $asked
     * @return array{total: int, rows: list<array<string, mixed>>}
     */
    public function low(array $scope, array $asked, ?int $page): array
    {
        $courses = $this->chosen($asked);
        $found = $this->tally->low(array_map(strval(...), array_keys($courses)), $this->filter($scope, $courses), $asked['below'], $page, self::SIZE);
        $names = $this->people->describe(array_values(array_unique(array_column($found['rows'], 'student_id'))));

        return ['total' => $found['total'], 'rows' => array_map(fn (array $r): array => [...$r, 'id' => "{$r['student_id']}/{$r['course_id']}", 'name' => self::name($names[$r['student_id']] ?? null), 'course' => $courses[$r['course_id']]], $found['rows'])];
    }

    /**
     * Cada curso, primero el que peor va; al final, donde todavía no se pasó lista.
     *
     * @param  Scope  $scope
     * @param  Asked  $asked
     * @return list<array<string, mixed>>
     */
    public function byCourse(array $scope, array $asked): array
    {
        $places = $this->places($scope, $asked);
        $names = $this->teachers(array_column($places, 'id'));

        return self::worstFirst(array_map(fn (array $p): array => [...$p, 'teachers' => implode(' · ', array_map(fn (string $id): string => $names[$id] ?? '', $p['teachers']))], $places), 'title');
    }

    /**
     * Cada docente, con todos sus cursos sumados. Un curso de dos docentes cuenta en los dos.
     *
     * @param  Scope  $scope
     * @param  Asked  $asked
     * @return list<array<string, mixed>>
     */
    public function byTeacher(array $scope, array $asked): array
    {
        $places = $this->places($scope, $asked);
        $rows = [];
        foreach ($this->teachers(array_column($places, 'id')) as $id => $name) {
            if ($asked['teacher'] !== null && $asked['teacher'] !== $id) {
                continue;
            }
            $mine = array_values(array_filter($places, fn (array $p): bool => in_array($id, $p['teachers'], true)));
            $sum = fn (string $what): int => (int) array_sum(array_column($mine, $what));
            $expected = $sum('present') + $sum('late') + $sum('absent');
            $rows[] = ['id' => $id, 'name' => $name, 'courses' => count($mine), 'sessions' => $sum('sessions'), 'low' => $sum('low'), 'percent' => $expected === 0 ? null : (int) round(100 * ($sum('present') + $sum('late')) / $expected)];
        }

        return self::worstFirst($rows, 'name');
    }

    /**
     * El consolidado por alumno y por mes. El documento de identidad va solo para quien administra a las personas.
     *
     * @param  Scope  $scope
     * @param  Asked  $asked
     * @return array{head: list<string>, rows: list<list<string|int|null>>}
     */
    public function months(array $scope, array $asked): array
    {
        $courses = $this->chosen($asked);
        $found = $this->tally->byMonth(array_map(strval(...), array_keys($courses)), $this->filter($scope, $courses));
        $months = array_keys(array_merge([], ...array_values($found)));
        $months = array_values(array_unique(array_map(strval(...), $months)));
        sort($months);
        $ids = array_map(strval(...), array_keys($found));
        $codes = $this->people->describe($ids);
        $papers = $this->person->isAdministrator() && $this->person->may('people.manage') ? $this->documents($ids) : null;
        $counts = ['Asistió', 'Tarde', 'Faltó', 'Justificada'];
        $head = ['Apellidos y nombres', 'Código', ...($papers === null ? [] : ['N.º de documento'])];
        foreach ($months as $month) {
            $name = self::MONTHS[(int) substr($month, 5) - 1].' '.substr($month, 0, 4);
            array_push($head, ...array_map(fn (string $c): string => "$name · $c", $counts));
        }
        $rows = [];
        foreach ($this->named($ids) as $p) {
            $row = [$p['name'], $codes[$p['id']]['code'] ?? '', ...($papers === null ? [] : [$papers[$p['id']] ?? ''])];
            $total = [0, 0, 0, 0];
            foreach ($months as $month) {
                $n = $found[$p['id']][$month] ?? self::NOTHING;
                foreach ([$n['present'], $n['late'], $n['absent'], $n['excused']] as $i => $value) {
                    $total[$i] += $value;
                    // Un mes sin lista se deja vacío: un cero diría que nunca vino
                    $row[] = isset($found[$p['id']][$month]) ? $value : null;
                }
            }
            $expected = $total[0] + $total[1] + $total[2];
            $rows[] = [...$row, ...$total, $expected === 0 ? null : (int) round(100 * ($total[0] + $total[1]) / $expected)];
        }

        return ['head' => [...$head, ...array_map(fn (string $c): string => "Total · $c", $counts), 'Asistencia (%)'], 'rows' => $rows];
    }

    /**
     * @param  Asked  $asked
     * @return array<string, string> de los cursos que acompaña, los elegidos
     */
    public function chosen(array $asked): array
    {
        $courses = $this->standing->followed();
        if ($asked['course'] !== null) {
            $courses = isset($courses[$asked['course']]) ? [$asked['course'] => $courses[$asked['course']]] : abort(404);
        }
        if ($asked['teacher'] !== null) {
            $labels = $this->standing->labels(array_map(strval(...), array_keys($courses)));
            $courses = array_filter($courses, fn (string $id): bool => in_array($asked['teacher'], $labels[$id]['teachers'] ?? [], true), ARRAY_FILTER_USE_KEY);
        }

        return $courses;
    }

    /**
     * @param  Scope  $scope
     * @param  Asked  $asked
     * @return list<Place>
     */
    private function places(array $scope, array $asked): array
    {
        $courses = $this->chosen($asked);
        $ids = array_map(strval(...), array_keys($courses));
        $counts = $this->tally->byCourse($ids, $this->filter($scope, $courses), $asked['below']);
        $labels = $this->standing->labels($ids);

        return array_map(fn (string $id): array => ['id' => $id, 'title' => $courses[$id], 'teachers' => $labels[$id]['teachers'] ?? [], ...($counts[$id] ?? ['sessions' => 0, ...self::NOTHING, 'low' => 0])], $ids);
    }

    /**
     * @param  Scope  $scope
     * @param  array<string, string>  $courses
     * @return array{from: string|null, to: string|null, students: list<string>|null}
     */
    private function filter(array $scope, array $courses): array
    {
        $everyone = $scope['group'] === null && array_filter($scope['own'], fn (mixed $v): bool => $v !== null && $v !== '') === [];

        return ['from' => $scope['from'], 'to' => $scope['to'], 'students' => $everyone ? null : $this->whose->among($scope, $this->tally->people(array_map(strval(...), array_keys($courses))))];
    }

    /**
     * @param  list<string>  $courseIds
     * @return array<string, string> el nombre de cada docente, en orden
     */
    private function teachers(array $courseIds): array
    {
        $ids = array_values(array_unique(array_merge([], ...array_column($this->standing->labels($courseIds), 'teachers'))));

        return array_column($this->named($ids), 'name', 'id');
    }

    /**
     * @param  list<string>  $ids
     * @return list<array{id: string, name: string}> por apellido
     */
    private function named(array $ids): array
    {
        $people = array_map(self::name(...), $this->people->describe($ids));
        uasort($people, fn (string $a, string $b): int => mb_strtolower($a) <=> mb_strtolower($b));

        return array_map(fn (string $id, string $name): array => ['id' => $id, 'name' => $name], array_map(strval(...), array_keys($people)), array_values($people));
    }

    /** @param array{first_name: string, last_name: string, email: string|null, code: string|null}|null $person */
    private static function name(?array $person): string
    {
        return $person === null ? '' : trim("{$person['last_name']}, {$person['first_name']}", ', ');
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, string>
     */
    private function documents(array $ids): array
    {
        return DB::table('users')->whereIn('id', $ids)->whereNotNull('document_number')->get(['id', 'document_type', 'document_number'])
            ->mapWithKeys(fn (stdClass $u): array => [(string) $u->id => (['CE' => 'CE ', 'PASSPORT' => 'Pasaporte '][$u->document_type] ?? '').$u->document_number])->all();
    }

    /**
     * @template T of array{percent: int|null, ...}
     *
     * @param  list<T>  $rows
     * @return list<T>
     */
    private static function worstFirst(array $rows, string $name): array
    {
        usort($rows, fn (array $a, array $b): int => [$a['percent'] ?? 101, mb_strtolower((string) ($a[$name] ?? ''))] <=> [$b['percent'] ?? 101, mb_strtolower((string) ($b[$name] ?? ''))]);

        return $rows;
    }

    /**
     * @param  array<array-key, string>  $marks
     * @return Count
     */
    private static function count(array $marks): array
    {
        $n = array_count_values($marks);
        [$present, $late, $absent, $excused] = [$n['PRESENT'] ?? 0, $n['LATE'] ?? 0, $n['ABSENT'] ?? 0, $n['EXCUSED'] ?? 0];
        $expected = $present + $late + $absent;

        return ['present' => $present, 'late' => $late, 'absent' => $absent, 'excused' => $excused, 'percent' => $expected === 0 ? null : (int) round(100 * ($present + $late) / $expected)];
    }
}
