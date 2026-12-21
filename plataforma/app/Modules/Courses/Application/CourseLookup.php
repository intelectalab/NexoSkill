<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use Illuminate\Support\Facades\DB;

final readonly class CourseLookup implements CourseDirectory
{
    public function __construct(private CourseAccess $access) {}

    public function authorize(string $courseId): void
    {
        $this->access->authorize($courseId);
    }

    public function canEdit(string $courseId): bool
    {
        return $this->access->canEdit($courseId);
    }

    public function teaches(string $courseId): bool
    {
        return $this->access->teaches($courseId);
    }

    public function activitiesWith(string $questionId): array
    {
        return array_values(DB::table('resource_questions as q')->join('course_resources as r', 'r.id', '=', 'q.resource_id')->join('courses as c', 'c.id', '=', 'r.course_id')
            ->where('q.question_id', $questionId)->orderBy('c.title')->orderBy('r.title')->get(['r.title', 'c.title as course'])
            ->map(fn (object $r): string => "«{$r->title}» de «{$r->course}»")->all());
    }
}
