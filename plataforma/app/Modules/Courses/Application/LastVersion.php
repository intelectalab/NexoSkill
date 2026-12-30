<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use Illuminate\Contracts\Database\Query\Expression;
use Illuminate\Support\Facades\DB;

/**
 * Ocultar un curso le quita su foto publicada, y así nadie más lo encuentra. Para lo que mira el personal —notas,
 * avance, informes— vale la última que tuvo: todo sigue ahí aunque los alumnos no lo vean.
 */
final class LastVersion
{
    /** Para unir `courses as c` con `course_versions as v`. */
    public static function ofCourse(): Expression
    {
        return DB::raw('coalesce(c.published_version_id, (select l.id from course_versions l where l.tenant_id = c.tenant_id and l.course_id = c.id order by l.number desc limit 1))');
    }

    /** @return array{id: string, snapshot: array<string, mixed>}|null null: nunca se mostró */
    public static function get(string $courseId): ?array
    {
        $row = DB::table('course_versions')->where('course_id', $courseId)->orderByDesc('number')->first(['id', 'snapshot']);

        return $row === null ? null : ['id' => (string) $row->id, 'snapshot' => LearnerCourse::decode((string) $row->snapshot)];
    }
}
