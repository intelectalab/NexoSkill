<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use Illuminate\Support\Facades\DB;

/** Un curso visible muestra solo cada cambio. El que está oculto no se toca. */
final readonly class PublishChanges
{
    public function __construct(private PublishCourse $publish) {}

    /** @return array{version: int|null, problem: string|null}|null null: no le tocaba */
    public function __invoke(string $courseId, int $attempt = 0): ?array
    {
        $course = DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->where('c.id', $courseId)
            ->where('c.status', 'PUBLISHED')->first(['c.publish_problem', 'c.draft_changed_at', 'v.published_at']);
        if ($course === null) {
            return null;
        }
        $waits = $attempt > 0 && PublishCourse::isChecking((string) $course->publish_problem);

        return $course->draft_changed_at > $course->published_at || $waits ? ($this->publish)($courseId, quiet: true, attempt: $attempt) : null;
    }
}
