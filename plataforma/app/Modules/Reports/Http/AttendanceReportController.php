<?php

declare(strict_types=1);

namespace App\Modules\Reports\Http;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Reports\Application\AttendanceReport;
use App\Shared\Files\ListSheet;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * La asistencia de un curso y la de toda la institución, en la pantalla o en Excel.
 *
 * @phpstan-import-type Asked from AttendanceReport
 */
final readonly class AttendanceReportController
{
    /** En el Perú, con tres de cada diez faltas se puede perder el año. */
    private const int BELOW = 70;

    public function __construct(private AttendanceReport $report, private CourseDirectory $courses) {}

    public function course(Request $request, string $course): JsonResponse
    {
        $data = $this->report->course($course, Scope::of($request));

        return new JsonResponse(['data' => [...$data, 'people' => array_map(fn (array $p): array => [...$p, 'marks' => (object) $p['marks']], $data['people'])]]);
    }

    public function courseSheet(Request $request, string $course): BinaryFileResponse
    {
        $data = $this->report->course($course, Scope::of($request));
        $percents = array_column($data['sessions'], 'percent');
        $rows = array_map(fn (array $p): array => [$p['name'], $p['percent'], ...($data['graded'] ? [self::bare($p['grade'])] : []), $p['present'], $p['late'], $p['absent'], $p['excused'],
            ...array_map(fn (array $s): string => AttendanceReport::MARKS[$p['marks'][$s['id']] ?? ''] ?? '', $data['sessions'])], $data['people']);

        return ListSheet::download('asistencia-del-curso.xlsx', 'Asistencia del curso', [['Curso', $this->title($course)], ['Sesiones', count($data['sessions'])]],
            ['Alumno', 'Asistencia (%)', ...($data['graded'] ? ['Nota de asistencia'] : []), ...array_values(AttendanceReport::MARKS), ...array_map(fn (array $s): string => trim("{$s['date']} {$s['title']}"), $data['sessions'])],
            [...$rows, ['Todo el curso (%)', $data['percent'], ...($data['graded'] ? [null] : []), null, null, null, null, ...$percents]]);
    }

    public function index(Request $request): JsonResponse
    {
        [$view, $asked] = self::read($request);
        $scope = Scope::of($request);
        $page = max(1, $request->integer('page'));
        if ($view === 'low') {
            ['total' => $total, 'rows' => $rows] = $this->report->low($scope, $asked, $page);
        } else {
            $all = $view === 'courses' ? $this->report->byCourse($scope, $asked) : $this->report->byTeacher($scope, $asked);
            [$total, $rows] = [count($all), array_slice($all, ($page - 1) * AttendanceReport::SIZE, AttendanceReport::SIZE)];
        }

        return new JsonResponse(['data' => [...$this->report->summary($scope, $asked), 'rows' => $rows], 'meta' => ['total' => $total, 'page' => $page, 'pages' => max(1, (int) ceil($total / AttendanceReport::SIZE))]]);
    }

    public function sheet(Request $request): BinaryFileResponse
    {
        [$view, $asked] = self::read($request);
        $scope = Scope::of($request);
        $about = [...$this->about($scope, $asked), ['Por debajo de (%)', $asked['below']]];
        $counts = array_values(AttendanceReport::MARKS);

        return match ($view) {
            'courses' => ListSheet::download('asistencia-por-curso.xlsx', 'Asistencia por curso', $about, ['Curso', 'Docentes', 'Sesiones', 'Asistencia (%)', 'Alumnos por debajo'],
                array_map(fn (array $r): array => [$r['title'], $r['teachers'], $r['sessions'], $r['percent'], $r['low']], $this->report->byCourse($scope, $asked))),
            'teachers' => ListSheet::download('asistencia-por-docente.xlsx', 'Asistencia por docente', $about, ['Docente', 'Cursos', 'Sesiones', 'Asistencia (%)', 'Alumnos por debajo'],
                array_map(fn (array $r): array => [$r['name'], $r['courses'], $r['sessions'], $r['percent'], $r['low']], $this->report->byTeacher($scope, $asked))),
            default => ListSheet::download('alumnos-con-poca-asistencia.xlsx', 'Alumnos con poca asistencia', $about, ['Alumno', 'Curso', 'Asistencia (%)', ...$counts],
                array_map(fn (array $r): array => [$r['name'], $r['course'], $r['percent'], $r['present'], $r['late'], $r['absent'], $r['excused']], $this->report->low($scope, $asked, null)['rows'])),
        };
    }

    /** Un renglón por alumno y cuatro columnas por mes: se copia a la planilla que presenta la institución. */
    public function months(Request $request): BinaryFileResponse
    {
        [, $asked] = self::read($request);
        $scope = Scope::of($request);
        ['head' => $head, 'rows' => $rows] = $this->report->months($scope, $asked);

        return ListSheet::download('asistencia-por-mes.xlsx', 'Asistencia por alumno y por mes', $this->about($scope, $asked), $head, $rows);
    }

    /** @return array{string, Asked} */
    private static function read(Request $request): array
    {
        $request->validate(['view' => ['nullable', 'in:low,courses,teachers'], 'course' => ['nullable', 'uuid'], 'teacher' => ['nullable', 'uuid'], 'below' => ['nullable', 'integer', 'between:1,100'], 'page' => ['nullable', 'integer', 'between:1,100000']],
            ['below.*' => 'Un número de 1 a 100.']);

        return [$request->string('view')->value() ?: 'low', ['course' => $request->string('course')->value() ?: null, 'teacher' => $request->string('teacher')->value() ?: null, 'below' => $request->integer('below') ?: self::BELOW]];
    }

    /**
     * @param  array{from: string|null, to: string|null, ...}  $scope
     * @param  Asked  $asked
     * @return list<array{string, string|int}>
     */
    private function about(array $scope, array $asked): array
    {
        $courses = $this->report->chosen($asked);
        $told = ['Curso' => $asked['course'] === null ? '' : $courses[$asked['course']] ?? '', 'Desde' => $scope['from'] ?? '', 'Hasta' => $scope['to'] ?? ''];
        $told = array_filter($told, fn (string $said): bool => $said !== '');

        return [...array_map(fn (string $name, string $said): array => [$name, $said], array_keys($told), array_values($told)), ['Cursos', count($courses)]];
    }

    private function title(string $courseId): string
    {
        return $this->courses->titles([$courseId])[$courseId] ?? '';
    }

    /** «15.5 de 20»: solo el número, para poder promediarlo. */
    private static function bare(?string $shown): string|float|null
    {
        return $shown !== null && preg_match('/^(\d+(?:\.\d+)?) de \d+$/', $shown, $m) === 1 ? (float) $m[1] : $shown;
    }
}
