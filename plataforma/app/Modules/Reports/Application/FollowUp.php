<?php

declare(strict_types=1);

namespace App\Modules\Reports\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * A quién llamar primero. Describe lo que ya pasó; no predice nada. Las cifras se cuentan sobre la misma
 * lista que se muestra al tocarlas, así que no pueden decir otra cosa.
 *
 * @phpstan-type Line array{id: string, title: string, progress: int, final: array{shown: string, passes: bool}|null, reasons: list<string>}
 * @phpstan-type Row array{id: string, name: string, email: string|null, code: string|null, last_seen: string|null, days: int, reasons: list<string>, courses: list<Line>}
 */
final readonly class FollowUp
{
    /** Más días que estos sin entrar. También es la espera para quien recién se matriculó. */
    public const int DAYS = 10;

    /** Menos avance que este porcentaje. */
    public const int PROGRESS = 35;

    private const int PER_PAGE = 50;

    public function __construct(private CourseStanding $standing, private CourseResults $results, private StudentDirectory $people) {}

    /**
     * @param  string  $filter  ALL, CALL (algún motivo), AWAY, BEHIND o FAILING
     * @return array<string, mixed>
     */
    public function show(?string $courseId, string $filter, int $page): array
    {
        $followed = $this->standing->followed();
        abort_if($courseId !== null && ! isset($followed[$courseId]), 404);
        $rows = $this->rows($courseId === null ? $followed : [$courseId => $followed[$courseId]]);
        $shown = self::only($rows, $filter);

        return [
            'counts' => array_map(fn (string $f): int => count(self::only($rows, $f)), ['ALL' => 'ALL', 'CALL' => 'CALL', 'AWAY' => 'AWAY', 'BEHIND' => 'BEHIND', 'FAILING' => 'FAILING']),
            'limits' => ['days' => self::DAYS, 'progress' => self::PROGRESS],
            'titles' => (object) $followed,
            'courses' => self::byCourse($rows),
            'people' => array_slice($shown, ($page - 1) * self::PER_PAGE, self::PER_PAGE),
            'total' => count($shown), 'page' => $page, 'pages' => max(1, (int) ceil(count($shown) / self::PER_PAGE)),
        ];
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
