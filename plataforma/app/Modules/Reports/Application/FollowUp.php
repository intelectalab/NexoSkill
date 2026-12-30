<?php

declare(strict_types=1);

namespace App\Modules\Reports\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Practice\Application\Contracts\WeakTopics;
use App\Modules\Reports\Application\Contracts\NeedsAttention;
use App\Modules\Reports\Domain\Events\StudentReminded;
use App\Shared\Trend;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * A quién llamar primero. Describe lo que ya pasó; no predice nada. Las cifras se cuentan sobre la misma
 * lista que se muestra al tocarlas, así que no pueden decir otra cosa.
 *
 * @phpstan-import-type Scope from Whose
 *
 * @phpstan-type Line array{id: string, title: string, progress: int, final: array{shown: string, passes: bool}|null, reasons: list<string>}
 * @phpstan-type Row array{id: string, name: string, email: string|null, code: string|null, last_seen: string|null, days: int, reasons: list<string>, courses: list<Line>}
 */
final readonly class FollowUp implements NeedsAttention
{
    /** Más días que estos sin entrar. También es la espera para quien recién se matriculó. */
    public const int DAYS = 10;

    /** Menos avance que este porcentaje. */
    public const int PROGRESS = 35;

    private const int PER_PAGE = 50;

    public function __construct(private CourseStanding $standing, private CourseResults $results, private StudentDirectory $people, private WeakTopics $weak, private Whose $whose) {}

    /**
     * @param  string  $filter  ALL, CALL (algún motivo), AWAY, BEHIND o FAILING
     * @param  Scope|null  $scope  de quiénes; null: de todos
     * @return array<string, mixed>
     */
    public function show(?string $courseId, string $filter, int $page, ?string $studentId = null, ?array $scope = null): array
    {
        $followed = $this->standing->followed();
        abort_if($courseId !== null && ! isset($followed[$courseId]), 404);
        $rows = $this->rows($courseId === null ? $followed : [$courseId => $followed[$courseId]]);
        if ($studentId !== null) {
            $rows = array_values(array_filter($rows, fn (array $r): bool => $r['id'] === $studentId));
            abort_if($rows === [], 404);
        }
        if ($scope !== null) {
            $mine = array_flip($this->whose->among($scope, array_column($rows, 'id')));
            $rows = array_values(array_filter($rows, fn (array $r): bool => isset($mine[$r['id']])));
        }
        $shown = self::only($rows, $filter);

        return [
            'counts' => array_map(fn (string $f): int => count(self::only($rows, $f)), ['ALL' => 'ALL', 'CALL' => 'CALL', 'AWAY' => 'AWAY', 'BEHIND' => 'BEHIND', 'FAILING' => 'FAILING']),
            'limits' => ['days' => self::DAYS, 'progress' => self::PROGRESS],
            'titles' => (object) $followed,
            'courses' => self::byCourse($rows),
            'people' => array_map(fn (array $r): array => [...$r, 'courses' => array_map(fn (array $c): array => [...$c, 'reminded' => $c['reasons'] !== [] && Cache::has(self::reminder($c['id'], $r['id']))], $r['courses'])], array_slice($shown, ($page - 1) * self::PER_PAGE, self::PER_PAGE)),
            'total' => count($shown), 'page' => $page, 'pages' => max(1, (int) ceil(count($shown) / self::PER_PAGE)),
        ];
    }

    /**
     * Lo que resume el panel. «En riesgo» pide dos motivos o más en un mismo curso: uno solo es una señal, no una alarma. Quien lo está en dos cursos es una persona y dos renglones.
     *
     * @return array{students: int, courses: list<array{id: string, title: string, students: int, progress: int, graded: int, passing: int}>, risk: int, help: list<array<string, mixed>>}
     */
    public function panel(): array
    {
        $followed = $this->standing->followed();
        $rows = $this->rows($followed);
        $lines = $help = [];
        foreach ($rows as $row) {
            foreach ($row['courses'] as $c) {
                $lines[$c['id']][] = $c;
                if (count($c['reasons']) >= 2) {
                    $help[] = ['id' => $row['id'], 'name' => $row['name'], 'course' => ['id' => $c['id'], 'title' => $c['title']], 'reasons' => $c['reasons'], 'days' => $row['last_seen'] === null ? null : $row['days'], 'reminded' => Cache::has(self::reminder($c['id'], $row['id']))];
                }
            }
        }
        usort($help, fn (array $a, array $b): int => count($b['reasons']) <=> count($a['reasons']));

        $courses = [];
        foreach ($followed as $id => $title) {
            $mine = $lines[$id] ?? [];
            $finals = array_filter(array_column($mine, 'final'));
            $courses[] = ['id' => $id, 'title' => $title, 'students' => count($mine), 'progress' => $mine === [] ? 0 : intdiv((int) array_sum(array_column($mine, 'progress')), count($mine)),
                'graded' => count($finals), 'passing' => count(array_filter(array_column($finals, 'passes')))];
        }

        return ['students' => count($rows), 'courses' => $courses, 'risk' => count(array_unique(array_column($help, 'id'))), 'help' => array_slice($help, 0, 5)];
    }

    /**
     * Lo que la administración mira de toda la institución.
     *
     * @return array<string, mixed>
     */
    public function institution(int $days): array
    {
        $trend = Trend::of($days);
        $students = $this->students();
        $since = $trend->start();
        $active = count(array_filter($this->people->lastSeen($students), fn (?string $at): bool => $at !== null && CarbonImmutable::parse($at) >= $since));

        $courses = $this->standing->coursesByTeacher();
        $ids = $this->people->withRole('TEACHER');
        $seen = $this->people->lastSeen($ids);
        $teachers = [];
        foreach ($this->people->describe($ids) as $id => $p) {
            $teachers[] = ['id' => $id, 'name' => trim("{$p['first_name']} {$p['last_name']}"), 'courses' => $courses[$id] ?? 0, 'last_seen' => $seen[$id] ?? null];
        }
        usort($teachers, fn (array $a, array $b): int => [$b['last_seen'], $a['name']] <=> [$a['last_seen'], $b['name']]);

        return [
            'enrollments' => $trend->show($this->standing->enrolledSince($trend->since()->toIso8601String())),
            'active' => ['now' => $active, 'all' => count($students)],
            'ungraded' => $this->results->ungraded(array_map(strval(...), array_keys($this->standing->followed()))),
            'invited' => $this->people->invited(),
            'teachers' => array_slice($teachers, 0, 5),
        ];
    }

    /** @return list<array{weekday: int, slot: int, visits: int}> */
    public function visits(int $days): array
    {
        return $this->people->visits($this->students(), $days);
    }

    /** @return list<array{id: string, name: string, detail: string|null}> los de sus cursos que se llaman así o tienen ese correo o código */
    public function find(string $text): array
    {
        $plain = fn (string $t): string => mb_strtolower(Str::ascii($t));
        $found = [];
        foreach ($this->people->describe($this->students()) as $id => $p) {
            $name = trim("{$p['first_name']} {$p['last_name']}");
            if (str_contains($plain("$name {$p['email']} {$p['code']}"), $plain($text))) {
                $found[] = ['id' => $id, 'name' => $name, 'detail' => $p['email'] ?? $p['code']];
            }
        }
        usort($found, fn (array $a, array $b): int => $plain($a['name']) <=> $plain($b['name']));

        return array_slice($found, 0, 6);
    }

    /** Le recuerda el curso a un alumno que lo dejó. El mismo recordatorio, como mucho uno por semana aunque lo pidan dos docentes. */
    public function remind(string $courseId, string $studentId): void
    {
        $followed = $this->standing->followed();
        abort_unless(isset($followed[$courseId]) && $this->standing->of($courseId, $studentId) !== [], 404);
        if (Cache::add(self::reminder($courseId, $studentId), true, now()->addWeek())) {
            event(new StudentReminded($studentId, $courseId, $followed[$courseId]));
        }
    }

    /**
     * A todos los de una lista, cada quien por el curso donde tiene más motivos. A quien ya se le avisó esta semana no se le repite.
     *
     * @return int a cuántos les llega
     */
    public function remindAll(?string $courseId, string $filter): int
    {
        $followed = $this->standing->followed();
        abort_if($courseId !== null && ! isset($followed[$courseId]), 404);
        $sent = 0;
        foreach (self::only($this->rows($courseId === null ? $followed : [$courseId => $followed[$courseId]]), $filter) as $row) {
            $lines = array_filter($row['courses'], fn (array $c): bool => $filter === 'CALL' ? $c['reasons'] !== [] : in_array($filter, $c['reasons'], true));
            usort($lines, fn (array $a, array $b): int => count($b['reasons']) <=> count($a['reasons']));
            // Quien ya recibió el de otro de sus cursos esta semana tampoco recibe este
            if ($lines === [] || array_filter($lines, fn (array $c): bool => Cache::has(self::reminder($c['id'], $row['id']))) !== []) {
                continue;
            }
            if (Cache::add(self::reminder($lines[0]['id'], $row['id']), true, now()->addWeek())) {
                event(new StudentReminded($row['id'], $lines[0]['id'], $followed[$lines[0]['id']]));
                $sent++;
            }
        }

        return $sent;
    }

    public function of(array $courses): array
    {
        $found = [];
        foreach (self::only($this->rows($courses), 'CALL') as $row) {
            // El curso donde tiene más motivos: con dos a la vez el aviso no se entiende
            $line = collect($row['courses'])->sortByDesc(fn (array $c): int => count($c['reasons']))->first();
            if ($line !== null) {
                $found[] = ['id' => $row['id'], 'line' => $line, 'name' => $row['name'], 'away' => $row['last_seen'] === null ? 'nunca entró' : "no entra hace {$row['days']} días"];
            }
        }
        $weak = [];
        foreach (array_unique(array_map(fn (array $f): string => $f['line']['id'], $found)) as $course) {
            $weak[$course] = $this->weak->of($course, array_column(array_filter($found, fn (array $f): bool => $f['line']['id'] === $course), 'id'));
        }

        return array_map(fn (array $f): array => ['name' => $f['name'], 'course' => $f['line']['title'], 'reasons' => [
            ...array_map(fn (string $r): string => match ($r) {
                'AWAY' => $f['away'], 'BEHIND' => "lleva {$f['line']['progress']} % del curso", default => 'va por debajo de la nota para aprobar'
            }, $f['line']['reasons']),
            ...(isset($weak[$f['line']['id']][$f['id']]) ? ["tiene por repasar «{$weak[$f['line']['id']][$f['id']]}»"] : []),
        ]], $found);
    }

    private static function reminder(string $courseId, string $studentId): string
    {
        return "reminded:$courseId:$studentId";
    }

    /** @return list<string> */
    private function students(): array
    {
        $ids = [];
        foreach (array_keys($this->standing->followed()) as $course) {
            $ids += array_flip(array_column($this->standing->of($course), 'student_id'));
        }

        return array_keys($ids);
    }

    /**
     * @param  array<string, string>  $courses
     * @return list<Row> primero quien reúne más motivos y, entre ellos, quien lleva más días sin entrar
     */
    private function rows(array $courses): array
    {
        $zone = (string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima');
        $today = CarbonImmutable::now($zone)->startOfDay();
        $daysSince = fn (string $at): int => max(0, (int) round(CarbonImmutable::parse($at)->setTimezone($zone)->startOfDay()->diffInDays($today)));

        $standings = $finals = $students = [];
        foreach (array_keys($courses) as $course) {
            $standings[$course] = $this->standing->of($course);
            $ids = array_column($standings[$course], 'student_id');
            $finals[$course] = $this->results->finals($course, $ids);
            $students += array_flip($ids);
        }
        /** @var list<string> $ids */
        $ids = array_keys($students);
        $people = $this->people->describe($ids);
        $seen = $this->people->lastSeen($ids);

        $rows = [];
        foreach ($standings as $course => $list) {
            foreach ($list as $s) {
                $id = $s['student_id'];
                $final = $finals[$course][$id] ?? null;
                $shown = $final['shown'] ?? null;
                $here = $daysSince($s['enrolled_at']);
                $days = isset($seen[$id]) ? $daysSince($seen[$id]) : $here;
                $open = $s['required'] > 0 && $s['finished'] < $s['required'];
                $reasons = array_keys(array_filter([
                    // Quien ya terminó no tiene a qué entrar; a quien recién llegó se le da el mismo plazo
                    'AWAY' => $open && min($days, $here) > self::DAYS,
                    'BEHIND' => $open && $here > self::DAYS && $s['percent'] < self::PROGRESS,
                    'FAILING' => $shown !== null && ! ($final['passes'] ?? false),
                ]));
                $rows[$id] ??= ['id' => $id, 'name' => trim(($people[$id]['first_name'] ?? '').' '.($people[$id]['last_name'] ?? '')), 'email' => $people[$id]['email'] ?? null, 'code' => $people[$id]['code'] ?? null,
                    'last_seen' => $seen[$id] ?? null, 'days' => $days, 'reasons' => [], 'courses' => []];
                $rows[$id]['days'] = max($rows[$id]['days'], $days);
                $rows[$id]['reasons'] = array_values(array_unique([...$rows[$id]['reasons'], ...$reasons]));
                $rows[$id]['courses'][] = ['id' => $course, 'title' => $courses[$course], 'progress' => $s['percent'], 'final' => $shown === null ? null : ['shown' => $shown, 'passes' => $final['passes'] ?? false], 'reasons' => $reasons];
            }
        }
        $rows = array_values($rows);
        usort($rows, fn (array $a, array $b): int => [count($b['reasons']), $b['days'], mb_strtolower($a['name'])] <=> [count($a['reasons']), $a['days'], mb_strtolower($b['name'])]);

        return $rows;
    }

    /**
     * @param  list<Row>  $rows
     * @return list<Row>
     */
    private static function only(array $rows, string $filter): array
    {
        return array_values(array_filter($rows, fn (array $r): bool => match ($filter) {
            'ALL' => true,
            'CALL' => $r['reasons'] !== [],
            default => in_array($filter, $r['reasons'], true),
        }));
    }

    /**
     * @param  list<Row>  $rows
     * @return list<array{id: string, title: string, students: int, progress: int, call: int}>
     */
    private static function byCourse(array $rows): array
    {
        $courses = [];
        foreach ($rows as $row) {
            foreach ($row['courses'] as $c) {
                $courses[$c['id']] ??= ['id' => $c['id'], 'title' => $c['title'], 'students' => 0, 'progress' => 0, 'call' => 0];
                $courses[$c['id']]['students']++;
                $courses[$c['id']]['progress'] += $c['progress'];
                $courses[$c['id']]['call'] += (int) ($c['reasons'] !== []);
            }
        }
        $courses = array_map(fn (array $c): array => [...$c, 'progress' => intdiv($c['progress'], $c['students'])], array_values($courses));
        usort($courses, fn (array $a, array $b): int => [$b['call'], $a['title']] <=> [$a['call'], $b['title']]);

        return $courses;
    }
}
