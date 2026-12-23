<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/** Las preguntas que se pueden practicar: publicadas, que se corrigen solas y que no sirven para evaluar. */
final readonly class PracticeQuestions
{
    public function __construct(private CourseDirectory $courses) {}

    /**
     * Las del banco general y las de esos cursos.
     *
     * @param  list<string>|null  $courseIds  null: las de todos los cursos
     */
    public function query(?array $courseIds): Builder
    {
        return DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
            ->join('question_versions as v', 'v.id', '=', 'q.current_version_id')
            ->where('q.status', 'PUBLISHED')->where('t.status', 'ACTIVE')->where('q.exam_only', false)
            ->whereIn('v.kind', KindCatalog::practicable())
            ->whereNotIn('q.id', $this->courses->quizQuestions())
            ->when($courseIds !== null, fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereNull('b.course_id')->orWhereIn('b.course_id', $courseIds)));
    }
}
