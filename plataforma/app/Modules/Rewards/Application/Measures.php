<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Participation\Application\Contracts\ForumActivity;
use App\Modules\Questions\Application\Contracts\QuizResults;
use Illuminate\Support\Facades\DB;

/**
 * Lo que lleva hecho cada alumno, para las insignias. El que mira cuánto le falta y el servidor que la entrega usan
 * el mismo cálculo. Quien llama ya tiene permiso de servidor.
 *
 * @phpstan-type Measure array{levels: int, courses: array<string, array{done: bool, tasks: int, grade: float, posts: int}>}
 */
final readonly class Measures
{
    public function __construct(private CourseDirectory $courses, private CourseStanding $standing, private QuizResults $quizzes, private ForumActivity $forum) {}

    /**
     * @param  list<string>  $studentIds
     * @return array<string, Measure>
     */
    public function of(array $studentIds): array
    {
        $attended = array_combine($studentIds, array_map(fn (string $id): array => array_keys($this->courses->attended($id)), $studentIds));
        $courseIds = array_values(array_unique(array_merge(...array_values($attended))));
        $tasks = $quizzes = [];
        foreach ($this->standing->items($courseIds) as $item) {
            if ($item['type'] === 'TASK') {
                $tasks[$item['course_id']][] = $item['id'];
            } elseif ($item['type'] === 'QUIZ') {
                $quizzes[$item['id']] = $item['course_id'];
            }
        }

        $best = [];
        foreach ($this->quizzes->grades(array_fill_keys(array_keys($quizzes), 'BEST'), $studentIds) as $item => $students) {
            foreach ($students as $student => $grade) {
                $best[$student][$quizzes[$item]] = max($best[$student][$quizzes[$item]] ?? 0, $grade['percent'] ?? 0);
            }
        }
        $standing = [];
        foreach ($courseIds as $course) {
            foreach ($this->standing->of($course, count($studentIds) === 1 ? $studentIds[0] : null) as $s) {
                $standing[$s['student_id']][$course] = ['done' => $s['required'] > 0 && $s['finished'] >= $s['required'], 'tasks' => count(array_intersect($tasks[$course] ?? [], $s['done']))];
            }
        }
        $posts = $this->forum->posts($studentIds);
        $levels = DB::table('reward_points')->whereIn('user_id', $studentIds)->where('source', 'LEVEL')->groupBy('user_id')->selectRaw('user_id, count(*) as n')->pluck('n', 'user_id');

        $measures = [];
        foreach ($attended as $student => $courses) {
            $measures[$student] = ['levels' => (int) ($levels[$student] ?? 0), 'courses' => []];
            foreach ($courses as $course) {
                $measures[$student]['courses'][$course] = [
                    ...($standing[$student][$course] ?? ['done' => false, 'tasks' => 0]), 'grade' => (float) ($best[$student][$course] ?? 0), 'posts' => $posts[$student][$course] ?? 0,
                ];
            }
        }

        return $measures;
    }
}
