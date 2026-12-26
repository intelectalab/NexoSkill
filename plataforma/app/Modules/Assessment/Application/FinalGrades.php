<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Modules\Assessment\Application\Contracts\CourseResults;
use App\Modules\Questions\Application\Contracts\QuizResults;
use Illuminate\Support\Facades\DB;

final readonly class FinalGrades implements CourseResults
{
    public function __construct(private Gradebook $book, private QuizResults $quizzes) {}

    public function finals(string $courseId, array $studentIds, bool $closing = false): array
    {
        $rules = $this->book->rules($courseId);
        if ($rules === null || $rules['items'] === [] || $studentIds === []) {
            return array_fill_keys($studentIds, ['shown' => null, 'passes' => false, 'waiting' => 0]);
        }
        if ($closing) {
            $rules['zero'] = true;
        }
        $finals = [];
        foreach ($this->book->cells($courseId, $rules, $studentIds) as $student => $cells) {
            $percent = $this->book->final($rules, $cells)['percent'];
            $finals[$student] = ['shown' => $percent === null ? null : $rules['scale']->show($percent), 'passes' => $percent !== null && $rules['scale']->passes($percent),
                'waiting' => count(array_filter($cells, fn (array $c): bool => $c['state'] === 'REVIEW'))];
        }

        return $finals;
    }

    public function passMark(string $courseId): ?string
    {
        $rules = $this->book->rules($courseId);

        return $rules === null || $rules['items'] === [] ? null : $rules['scale']->show($rules['scale']->passPercent);
    }

    public function ungraded(array $courseIds): array
    {
        return ['answers' => count($this->quizzes->toReview($courseIds)), 'tasks' => DB::table('task_submissions')->whereIn('course_id', $courseIds)->where('status', 'SUBMITTED')->count()];
    }
}
