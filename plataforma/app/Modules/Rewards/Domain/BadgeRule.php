<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Domain;

/** Por qué se entrega una insignia. Premia lo que aprendió, no cuántas veces entró. */
enum BadgeRule: string
{
    case Forum = 'FORUM';       // participaciones en los foros
    case Levels = 'LEVELS';     // niveles dominados al practicar
    case Grade = 'GRADE';       // la mejor nota en un cuestionario, en porcentaje
    case Tasks = 'TASKS';       // tareas entregadas
    case Courses = 'COURSES';   // cursos terminados

    /** Lo que se domina al practicar no es de un curso. */
    public function fitsACourse(): bool
    {
        return $this !== self::Levels;
    }

    public function highest(bool $inACourse): int
    {
        return match (true) {
            $this === self::Grade => 100,
            $this === self::Courses && $inACourse => 1,
            default => 1000,
        };
    }

    /** @param array{levels: int, courses: array<string, array{done: bool, tasks: int, grade: float, posts: int}>} $measure */
    public function value(array $measure, ?string $courseId): int
    {
        $courses = $courseId === null ? $measure['courses'] : array_intersect_key($measure['courses'], [$courseId => true]);

        return (int) match ($this) {
            self::Levels => $measure['levels'],
            self::Forum => array_sum(array_column($courses, 'posts')),
            self::Tasks => array_sum(array_column($courses, 'tasks')),
            self::Courses => count(array_filter(array_column($courses, 'done'))),
            self::Grade => floor(max([0, ...array_column($courses, 'grade')])),
        };
    }
}
