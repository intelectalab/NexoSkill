<?php

declare(strict_types=1);

namespace App\Modules\Reports\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Certificates\Application\Contracts\IssuedCertificates;
use App\Modules\Courses\Application\Contracts\CourseCategories;
use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Questions\Application\Contracts\QuestionStats;
use App\Shared\Trend;
use Carbon\CarbonImmutable;

/**
 * Lo que un docente necesita para volver a enseñar: qué preguntas falló el grupo, cómo salieron las notas y cómo va cada
 * sección. Y, para toda la institución, un curso al lado de otro. Todo sale de lo que ya está guardado.
 *
 * @phpstan-import-type Scope from Whose
 */
final readonly class CourseInsights
{
    /** Lo que se responde con preguntas. */
    private const array ASKED = ['QUIZ', 'ACTIVITY'];

    public function __construct(private CourseDirectory $courses, private CourseStanding $standing, private CourseResults $results, private QuestionStats $stats, private StudentDirectory $people, private IssuedCertificates $certificates, private Whose $whose, private CourseCategories $categories) {}

    /**
     * @param  Scope  $scope
     * @return array<string, mixed>
     */
    public function questions(string $courseId, array $scope): array
    {
        [$students, $items] = $this->asked($courseId, $scope);
        [$from, $to] = $this->span($scope);
        $attempts = $this->stats->attempts(array_column($items, 'id'), $students, $from, $to);
        $rows = $this->stats->of(array_column($items, 'id'), $students, $from, $to);
        $topics = [];
        foreach ($rows as $row) {
            $topics[$row['topic']][] = $row;
        }

        return [
            'enough' => QuestionStats::ENOUGH, 'students' => count($students), 'groups' => $this->standing->groups($courseId), 'questions' => $rows,
            'items' => array_map(fn (array $i): array => ['id' => $i['id'], 'title' => $i['title'], 'type' => $i['type'], ...($attempts[$i['id']] ?? ['people' => 0, 'attempts' => 0, 'minutes' => null, 'average' => null])], $items),
            // Por categoría, de la que peor va a la que mejor: es lo que toca repasar
            'topics' => collect($topics)->map(fn (array $all, string $path): array => ['topic' => $path, 'questions' => count($all),
                'right' => (int) round(array_sum(array_map(fn (array $q): int => $q['right'] * $q['answers'], $all)) / max(1, array_sum(array_column($all, 'answers'))))])->sortBy('right')->values()->all(),
        ];
    }

    /**
     * @param  Scope  $scope
     * @return array{wrong: list<array{id: string, name: string}>, right: list<array{id: string, name: string}>}
     */
    public function people(string $courseId, string $questionId, array $scope): array
    {
        [$students, $items] = $this->asked($courseId, $scope);
        [$from, $to] = $this->span($scope);
        $who = $this->stats->people($questionId, array_column($items, 'id'), $students, $from, $to);

        return ['wrong' => $this->named($who['wrong']), 'right' => $this->named($who['right'])];
    }

    /**
     * Con fechas, solo quienes se matricularon entonces.
     *
     * @param  Scope  $scope
     * @return array<string, mixed>
     */
    public function grades(string $courseId, array $scope, int $days): array
    {
        $this->courses->authorize($courseId);
        $all = $this->enrolled($courseId, $scope);
        // Una sección al lado de otra: ahí la elegida no quita a las demás
        $ids = $this->whose->among([...$scope, 'group' => null], array_column($all, 'student_id'));
        $mine = $this->whose->among($scope, $ids);
        $holders = $this->certificates->holders([$courseId])[$courseId] ?? [];
        $progress = array_column($all, 'percent', 'student_id');
        $groups = array_map(function (array $g) use ($courseId, $holders, $progress, $ids): array {
            $one = $this->about($courseId, $this->standing->among([$g['id']], $ids), $holders, $progress);
            $grades = $one['grades'];

            return [...$g, 'students' => $one['students'], 'progress' => $one['progress'], 'certified' => $one['certified'], 'days' => $one['days'], 'mean' => $grades['mean'] ?? null, 'graded' => $grades['graded'] ?? 0, 'passing' => $grades['passing'] ?? 0];
        }, $this->standing->groups($courseId));
        $trend = Trend::of($days);

        return [...$this->about($courseId, $mine, $holders, $progress), 'groups' => $groups, 'finished' => $trend->show($this->standing->finishedSince($courseId, $mine, $trend->since()->toIso8601String())),
            'visits' => $this->people->visits($mine, $days)];
    }

    /**
     * @param  list<string>  $students
     * @param  list<string>  $holders
     * @param  array<string, int>  $progress
     * @return array{students: int, progress: int, certified: int, days: int|null, grades: array<string, mixed>|null}
     */
    private function about(string $courseId, array $students, array $holders, array $progress): array
    {
        return ['students' => count($students), 'progress' => $students === [] ? 0 : (int) round(array_sum(array_intersect_key($progress, array_flip($students))) / count($students)),
            'certified' => count(array_intersect($holders, $students)), 'days' => $this->days($courseId, $students), 'grades' => $this->results->summary($courseId, $students)];
    }

    /**
     * Cada curso en una fila, para compararlos. Con fechas, solo quienes se matricularon entonces.
     *
     * @return array{courses: list<array<string, mixed>>, teachers: array<string, string>, categories: list<string>, areas: list<array{name: string, drawing: string|null, parent: string|null}>}
     */
    public function courses(?string $from, ?string $to): array
    {
        $scope = ['group' => null, 'own' => [], 'from' => $from, 'to' => $to];
        $followed = $this->standing->followed();
        $ids = array_map(strval(...), array_keys($followed));
        $labels = $this->standing->labels($ids);
        $holders = $this->certificates->holders($ids);
        $rows = [];
        foreach ($followed as $id => $title) {
            $students = $this->enrolled((string) $id, $scope);
            $mine = array_column($students, 'student_id');
            $grades = $this->results->summary((string) $id, $mine);
            $rows[] = ['id' => $id, 'title' => $title, 'category' => $labels[$id]['category'] ?? null, 'teachers' => $labels[$id]['teachers'] ?? [], 'students' => count($mine),
                'progress' => $mine === [] ? null : (int) round(array_sum(array_column($students, 'percent')) / count($mine)), 'finished' => count(array_filter($students, fn (array $s): bool => $s['required'] > 0 && $s['finished'] === $s['required'])),
                'mean' => $grades['mean'] ?? null, 'graded' => $grades['graded'] ?? 0, 'passing' => $grades['passing'] ?? 0, 'certified' => count(array_intersect($holders[$id] ?? [], $mine)), 'days' => $this->days((string) $id, $mine)];
        }
        $teachers = $this->people->describe(array_values(array_unique(array_merge(...array_column($rows, 'teachers'), ...[[]]))));

        return ['courses' => $rows, 'teachers' => array_map(fn (array $p): string => trim("{$p['first_name']} {$p['last_name']}"), $teachers),
            'categories' => array_values(array_unique(array_filter(array_column($rows, 'category')))), 'areas' => $this->categories->shown()];
    }

    /**
     * Los del curso que se matricularon en esas fechas.
     *
     * @param  Scope  $scope
     * @return list<array{student_id: string, enrolled_at: string, done: list<string>, finished: int, required: int, percent: int}>
     */
    private function enrolled(string $courseId, array $scope): array
    {
        [$since, $until] = $this->span($scope);

        return array_values(array_filter($this->standing->of($courseId), fn (array $s): bool => ($since === null || CarbonImmutable::parse($s['enrolled_at']) >= $since) && ($until === null || CarbonImmutable::parse($s['enrolled_at']) < $until)));
    }

    /**
     * En cuántos días termina el curso el alumno del medio. Null: todavía no lo termina nadie.
     *
     * @param  list<string>  $students
     */
    private function days(string $courseId, array $students): ?int
    {
        $days = array_values($this->standing->daysToFinish($courseId, $students));
        sort($days);
        $n = count($days);

        return $n === 0 ? null : (int) round(($days[intdiv($n - 1, 2)] + $days[intdiv($n, 2)]) / 2);
    }

    /**
     * @param  Scope  $scope
     * @return array{list<string>, list<array{id: string, title: string, type: string}>} los alumnos que se miran y lo que respondieron
     */
    private function asked(string $courseId, array $scope): array
    {
        $this->courses->authorize($courseId);
        $students = $this->whose->among($scope, array_column($this->standing->of($courseId), 'student_id'));
        $items = array_filter($this->standing->items([$courseId]), fn (array $i): bool => in_array($i['type'], self::ASKED, true));

        return [$students, array_values(array_map(fn (array $i): array => ['id' => $i['id'], 'title' => $i['title'], 'type' => $i['type']], $items))];
    }

    /**
     * Los días elegidos, en la hora de la institución: el último entra completo.
     *
     * @param  Scope  $scope
     * @return array{string|null, string|null}
     */
    private function span(array $scope): array
    {
        $zone = Trend::of(7)->zone;

        return [$scope['from'] === null ? null : CarbonImmutable::parse($scope['from'], $zone)->utc()->toIso8601String(), $scope['to'] === null ? null : CarbonImmutable::parse($scope['to'], $zone)->addDay()->utc()->toIso8601String()];
    }

    /**
     * @param  list<string>  $ids
     * @return list<array{id: string, name: string}>
     */
    private function named(array $ids): array
    {
        $people = array_map(fn (array $p): string => trim("{$p['last_name']}, {$p['first_name']}", ', '), $this->people->describe($ids));
        uasort($people, fn (string $a, string $b): int => mb_strtolower($a) <=> mb_strtolower($b));

        return array_map(fn (string $id, string $name): array => ['id' => $id, 'name' => $name], array_map(strval(...), array_keys($people)), array_values($people));
    }
}
