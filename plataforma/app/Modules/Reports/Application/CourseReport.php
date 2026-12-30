<?php

declare(strict_types=1);

namespace App\Modules\Reports\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\StudentDirectory;

/**
 * Hasta dónde llega el grupo: cuántos terminan cada elemento y dónde se queda más gente.
 *
 * @phpstan-import-type Scope from Whose
 */
final readonly class CourseReport
{
    public function __construct(private CourseDirectory $courses, private CourseStanding $standing, private StudentDirectory $people, private Whose $whose) {}

    /**
     * @param  Scope  $scope
     * @return array<string, mixed> «enrolled»: todos los del curso; «students»: los que se miran
     */
    public function show(string $courseId, array $scope): array
    {
        $this->courses->authorize($courseId);
        $enrolled = $this->standing->of($courseId);
        $students = $this->whose->only($scope, $enrolled);
        $items = [];
        $drop = null;
        $before = count($students);
        foreach ($this->standing->items([$courseId]) as $item) {
            [$finished, $missing] = $this->split($students, $item);
            $done = count($finished);
            $all = $done + count($missing);
            $items[] = ['id' => $item['id'], 'title' => $item['title'], 'type' => $item['type'], 'section' => $item['section'], 'required' => $item['required'], 'done' => $done,
                'percent' => $all === 0 ? 0 : intdiv(100 * $done, $all), 'some' => $item['groups'] === null ? null : $all];
            // Lo optativo no corta el camino: la caída se mide de un obligatorio al siguiente
            if ($item['required']) {
                if ($before - $done > ($drop['lost'] ?? 0)) {
                    $drop = ['id' => $item['id'], 'lost' => $before - $done];
                }
                $before = $done;
            }
        }

        return ['published' => $this->courses->lastPublished($courseId) !== null, 'enrolled' => count($enrolled), 'students' => count($students), 'groups' => $this->standing->groups($courseId), 'items' => $items, 'drop' => $drop];
    }

    /**
     * Cada alumno contra cada actividad: si la terminó, si le falta o si no le toca.
     *
     * @param  Scope  $scope
     * @return array{items: list<array<string, mixed>>, people: list<array{id: string, name: string, done: list<string>, skips: list<string>, finished: int, required: int}>}
     */
    public function grid(string $courseId, array $scope): array
    {
        $this->courses->authorize($courseId);
        $students = $this->whose->only($scope, $this->standing->of($courseId));
        $items = $this->standing->items([$courseId]);
        $ids = array_column($students, 'student_id');
        $skips = [];
        foreach ($items as $item) {
            if ($item['groups'] !== null) {
                foreach (array_diff($ids, $this->standing->among($item['groups'], $ids)) as $id) {
                    $skips[$id][] = $item['id'];
                }
            }
        }
        $names = $this->people->describe($ids);
        $shown = array_flip(array_column($items, 'id'));
        $people = array_map(fn (array $s): array => ['id' => $s['student_id'], 'name' => trim(($names[$s['student_id']]['last_name'] ?? '').', '.($names[$s['student_id']]['first_name'] ?? ''), ', '),
            'done' => array_values(array_filter($s['done'], fn (string $id): bool => isset($shown[$id]))), 'skips' => $skips[$s['student_id']] ?? [], 'finished' => $s['finished'], 'required' => $s['required']], $students);
        usort($people, fn (array $a, array $b): int => mb_strtolower($a['name']) <=> mb_strtolower($b['name']));

        return ['items' => array_map(fn (array $i): array => ['id' => $i['id'], 'title' => $i['title'], 'section' => $i['section'], 'required' => $i['required']], $items), 'people' => $people];
    }

    /**
     * @param  Scope  $scope
     * @return array{done: list<string>, missing: list<string>} los nombres detrás de la cifra
     */
    public function item(string $courseId, string $itemId, array $scope): array
    {
        $this->courses->authorize($courseId);
        $item = array_column($this->standing->items([$courseId]), null, 'id')[$itemId] ?? abort(404);
        [$done, $missing] = $this->split($this->whose->only($scope, $this->standing->of($courseId)), $item);

        return ['done' => $this->names($done), 'missing' => $this->names($missing)];
    }

    /**
     * @param  list<array{student_id: string, enrolled_at: string, done: list<string>, finished: int, required: int, percent: int}>  $students
     * @param  array{id: string, groups: list<string>|null}  $item
     * @return array{list<string>, list<string>} de quienes lo ven, quién lo terminó y quién no
     */
    private function split(array $students, array $item): array
    {
        $done = $missing = [];
        $asked = array_flip($this->standing->among($item['groups'], array_column($students, 'student_id')));
        foreach (array_filter($students, fn (array $s): bool => isset($asked[$s['student_id']])) as $s) {
            in_array($item['id'], $s['done'], true) ? $done[] = $s['student_id'] : $missing[] = $s['student_id'];
        }

        return [$done, $missing];
    }

    /**
     * @param  list<string>  $ids
     * @return list<string>
     */
    private function names(array $ids): array
    {
        $people = $this->people->describe($ids);
        usort($people, fn (array $a, array $b): int => mb_strtolower("{$a['last_name']} {$a['first_name']}") <=> mb_strtolower("{$b['last_name']} {$b['first_name']}"));

        return array_map(fn (array $p): string => "{$p['first_name']} {$p['last_name']}", $people);
    }
}
