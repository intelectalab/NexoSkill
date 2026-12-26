<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Application\Contracts\StudentGrades;
use App\Modules\Courses\Application\Contracts\CourseDirectory;

/**
 * Mis notas: solo las de ese alumno.
 *
 * @phpstan-import-type Rules from Gradebook
 */
final readonly class LearnerGrades implements StudentGrades
{
    public function __construct(private Gradebook $book, private CourseDirectory $courses) {}

    public function list(string $studentId): array
    {
        $list = [];
        foreach ($this->courses->attended($studentId, 'lessons') as $id => $title) {
            $rules = $this->book->rules($id);
            if ($rules === null || $rules['items'] === []) {
                $list[] = ['id' => $id, 'title' => $title, 'graded' => 0, 'total' => 0, 'final' => null];

                continue;
            }
            $cells = $this->book->cells($id, $rules, [$studentId])[$studentId];
            $list[] = ['id' => $id, 'title' => $title, 'total' => count($rules['items']),
                'graded' => count(array_filter($cells, fn (array $c): bool => $c['percent'] !== null)), 'final' => self::final($rules, $this->book->final($rules, $cells)['percent'])];
        }

        return $list;
    }

    public function course(string $studentId, string $courseId): array
    {
        $title = $this->courses->attended($studentId)[$courseId] ?? abort(404);
        $rules = $this->book->rules($courseId) ?? abort(404);
        $cells = $this->book->cells($courseId, $rules, [$studentId])[$studentId] ?? [];
        $final = $this->book->final($rules, $cells);
        $needed = $this->book->needed($rules, $cells);
        $shares = Gradebook::shares($rules);
        $groups = array_column($rules['groups'], 'name', 'id');

        return [
            'id' => $courseId, 'title' => $title, 'final' => self::final($rules, $final['percent']), 'zero' => $rules['zero'], 'pass' => $rules['scale']->show($rules['scale']->passPercent),
            'needed' => ['state' => $needed['state'], 'grade' => isset($needed['percent']) ? $rules['scale']->atLeast($needed['percent']) : null],
            'items' => array_map(fn (array $i): array => [
                'id' => $i['id'], 'type' => $i['type'], 'title' => $i['title'], 'group' => $groups[$i['group'] ?? ''] ?? null, 'share' => $shares[$i['id']] ?? 0, 'substitute' => $i['substitute'],
                'state' => $cells[$i['id']]['state'], 'grade' => $cells[$i['id']]['percent'] === null ? null : $rules['scale']->show($cells[$i['id']]['percent']),
                'percent' => $cells[$i['id']]['percent'], 'note' => $final['notes'][$i['id']] ?? null,
            ], $rules['items']),
        ];
    }

    /**
     * @param  Rules  $rules
     * @return array{shown: string, percent: float, passes: bool}|null
     */
    private static function final(array $rules, ?float $percent): ?array
    {
        return $percent === null ? null : ['shown' => $rules['scale']->show($percent), 'percent' => $percent, 'passes' => $rules['scale']->passes($percent)];
    }
}
