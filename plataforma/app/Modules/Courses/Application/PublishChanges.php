<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Un curso que ya se publicó se publica solo con cada cambio. Si algo lo impide —un cuestionario sin preguntas—,
 * los alumnos siguen con lo anterior y el curso dice qué falta. El que nunca se publicó no se toca.
 */
final readonly class PublishChanges
{
    public function __construct(private PublishCourse $publish) {}

    /** @return array{version: int|null, problem: string|null}|null null: no le tocaba */
    public function __invoke(string $courseId, int $attempt = 0): ?array
    {
        $due = DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->where('c.id', $courseId)
            ->where('c.status', 'PUBLISHED')->whereColumn('c.draft_changed_at', '>', 'v.published_at')->exists();
        if (! $due) {
            return null;
        }
        try {
            return ['version' => ($this->publish)($courseId, quiet: true), 'problem' => null];
        } catch (ValidationException $e) {
            $problems = $e->errors()['publish'] ?? [$e->getMessage()];
            $why = mb_substr(implode(' ', $problems), 0, 500);
            DB::table('courses')->where('id', $courseId)->update(['publish_problem' => $why]);
            // El antivirus termina en segundos: entonces se intenta otra vez, sin que nadie vuelva
            if ($attempt < 6 && array_filter($problems, fn (string $p): bool => str_contains($p, PublishCourse::SCANNING)) !== []) {
                RetryPublish::for($courseId, $attempt + 1);
            }

            return ['version' => null, 'problem' => $why];
        }
    }
}
