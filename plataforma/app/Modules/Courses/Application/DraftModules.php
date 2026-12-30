<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseModules;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final readonly class DraftModules implements CourseModules
{
    public function __construct(private CourseAccess $access, private CourseDraft $draft) {}

    public function add(string $courseId, array $titles): array
    {
        if ($titles === []) {
            return [];
        }
        $this->authorize($courseId);

        return array_map(fn (string $title): string => $this->draft->addSection($courseId, $title), $titles);
    }

    public function dropEmpty(string $courseId, array $sectionIds): array
    {
        if ($sectionIds === []) {
            return [];
        }
        $this->authorize($courseId);

        return DB::transaction(function () use ($courseId, $sectionIds): array {
            // Con el módulo bloqueado, nadie le pone algo dentro mientras se quita
            $ids = array_values(array_map(strval(...), DB::table('course_sections')->where('course_id', $courseId)->whereIn('id', $sectionIds)->lockForUpdate()->pluck('id')->all()));
            $filled = array_values(array_map(strval(...), DB::table('course_items')->whereIn('section_id', $ids)->distinct()->pluck('section_id')->all()));
            foreach (array_diff($ids, $filled) as $id) {
                $this->draft->deleteSection($id);
            }

            return $filled;
        });
    }

    private function authorize(string $courseId): void
    {
        $this->access->authorize($courseId);
        if (! $this->access->person()->may('courses.edit')) {
            throw ValidationException::withMessages(['opens' => 'Tu rol no permite crear ni quitar módulos. Pídelo a quien arma el curso.']);
        }
    }
}
