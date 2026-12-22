<?php

declare(strict_types=1);

namespace App\Modules\Reports\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Identity\Application\Contracts\StudentDirectory;

/** Hasta dónde llega el grupo: cuántos terminan cada elemento y dónde se queda más gente. */
final readonly class CourseReport
{
    public function __construct(private CourseDirectory $courses, private CourseStanding $standing, private StudentDirectory $people) {}

    /** @return array<string, mixed> */
    public function show(string $courseId): array
    {
        $this->courses->authorize($courseId);
        $students = $this->standing->of($courseId);
        $items = [];
        $drop = null;
        $before = count($students);
        foreach ($this->standing->items([$courseId]) as $item) {
            $done = count($this->split($students, $item['id'])[0]);
            $items[] = ['id' => $item['id'], 'title' => $item['title'], 'type' => $item['type'], 'section' => $item['section'], 'required' => $item['required'], 'done' => $done,
                'percent' => $students === [] ? 0 : intdiv(100 * $done, count($students))];
            // Lo optativo no corta el camino: la caída se mide de un obligatorio al siguiente
            if ($item['required']) {
                if ($before - $done > ($drop['lost'] ?? 0)) {
                    $drop = ['id' => $item['id'], 'lost' => $before - $done];
                }
                $before = $done;
            }
        }

        return ['published' => $this->courses->published($courseId) !== null, 'students' => count($students), 'items' => $items, 'drop' => $drop];
    }

    /** @return array{done: list<string>, missing: list<string>} los nombres detrás de la cifra */
    public function item(string $courseId, string $itemId): array
    {
        $this->courses->authorize($courseId);
        abort_unless(in_array($itemId, array_column($this->standing->items([$courseId]), 'id'), true), 404);
        [$done, $missing] = $this->split($this->standing->of($courseId), $itemId);

        return ['done' => $this->names($done), 'missing' => $this->names($missing)];
    }

    /**
     * @param  list<array{student_id: string, enrolled_at: string, done: list<string>, finished: int, required: int, percent: int}>  $students
     * @return array{list<string>, list<string>} quién lo terminó y quién no
     */
    private function split(array $students, string $itemId): array
    {
        $done = $missing = [];
        foreach ($students as $s) {
            in_array($itemId, $s['done'], true) ? $done[] = $s['student_id'] : $missing[] = $s['student_id'];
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
