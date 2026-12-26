<?php

declare(strict_types=1);

namespace App\Modules\MockExams\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\MockExams\Application\Contracts\CourseMocks;
use App\Modules\MockExams\Application\Contracts\MockDates;
use App\Modules\Questions\Application\Contracts\MockBank;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Los simulacros guardados, con sus áreas, y quién puede ver cada uno.
 *
 * @phpstan-import-type Area from MockBank
 */
final readonly class MockShelf implements CourseMocks, MockDates
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private MockBank $bank) {}

    /** @return Collection<int, stdClass> del más nuevo al más antiguo */
    public function all(): Collection
    {
        return DB::table('mock_exams')->where('status', '<>', 'ARCHIVED')->orderByDesc('created_at')->orderBy('id')->get();
    }

    public function find(string $id): stdClass
    {
        return DB::table('mock_exams')->where('id', $id)->first() ?? abort(404);
    }

    /**
     * @param  list<string>  $mockIds
     * @return array<string, list<Area>> por simulacro, en orden
     */
    public function areas(array $mockIds): array
    {
        $rows = DB::table('mock_exam_areas')->whereIn('mock_exam_id', $mockIds)->orderBy('position')->get();
        $ids = $rows->pluck('id')->all();
        $topics = DB::table('mock_area_topics')->whereIn('area_id', $ids)->orderBy('skill_id')->get(['area_id', 'skill_id'])->groupBy('area_id');
        $questions = DB::table('mock_area_questions')->whereIn('area_id', $ids)->orderBy('position')->get(['area_id', 'question_id'])->groupBy('area_id');
        $areas = [];
        foreach ($rows as $a) {
            $areas[$a->mock_exam_id][] = [
                'id' => $a->id, 'name' => $a->name, 'level' => $a->level, 'count' => (int) $a->question_count, 'points' => (float) $a->points,
                'topics' => array_values(($topics->get($a->id) ?? collect())->pluck('skill_id')->all()),
                'questions' => array_values(($questions->get($a->id) ?? collect())->pluck('question_id')->all()),
            ];
        }

        return $areas;
    }

    /** @param list<array{name: string, topics: list<string>, level: string, count: int, points: float, questions: list<string>}> $areas */
    public function putAreas(string $mockId, array $areas): void
    {
        $tenant = ['tenant_id' => $this->context->tenantId()];
        DB::table('mock_exam_areas')->where('mock_exam_id', $mockId)->delete();
        foreach ($areas as $k => $a) {
            $id = (string) Str::uuid7();
            DB::table('mock_exam_areas')->insert([...$tenant, 'id' => $id, 'mock_exam_id' => $mockId, 'position' => $k + 1, 'name' => $a['name'], 'level' => $a['level'], 'question_count' => $a['count'], 'points' => $a['points']]);
            DB::table('mock_area_topics')->insert(array_map(fn (string $t): array => [...$tenant, 'area_id' => $id, 'skill_id' => $t], $a['topics']));
            DB::table('mock_area_questions')->insert(array_map(fn (string $q, int $i): array => [...$tenant, 'area_id' => $id, 'question_id' => $q, 'position' => $i + 1], $a['questions'], array_keys($a['questions'])));
        }
    }

    /** Lo cambia y ve sus resultados quien lo creó, el administrador y quien dicta el curso. */
    public function canManage(stdClass $mock): bool
    {
        return $mock->created_by === $this->person->id() || $this->person->isAdministrator() || $this->courses->canEdit($mock->course_id);
    }

    /**
     * Los que un alumno puede rendir: los de sus cursos.
     *
     * @return array<string, stdClass>
     */
    public function forStudent(string $studentId): array
    {
        $courses = array_keys($this->courses->attended($studentId, 'mocks'));

        return DB::table('mock_exams')->where('status', 'PUBLISHED')->whereIn('course_id', $courses)
            ->orderByDesc('created_at')->orderBy('id')->get()->keyBy('id')->all();
    }

    public function has(string $studentId, string $courseId): bool
    {
        // Lo que ya rindió se sigue viendo aunque lo hayan quitado
        return DB::table('mock_exams')->where('course_id', $courseId)->where('status', 'PUBLISHED')->exists()
            || DB::table('mock_exams')->where('course_id', $courseId)->whereIn('id', array_keys($this->bank->attempts($studentId)))->exists();
    }

    public function dated(): array
    {
        $student = $this->person->role() === 'STUDENT';
        $mocks = $student ? $this->forStudent($this->person->id())
            : $this->all()->filter(fn (stdClass $m): bool => $m->status === 'PUBLISHED' && $this->canManage($m))->all();
        $done = $student ? $this->bank->attempts($this->person->id()) : [];

        return array_values(array_map(fn (stdClass $m): array => [
            'id' => $m->id, 'title' => $m->title, 'course_id' => $m->course_id, 'opens_at' => $m->opens_at, 'closes_at' => $m->closes_at,
            'done' => array_filter($done[$m->id] ?? [], fn (array $a): bool => ! $a['open']) !== [],
        ], array_filter($mocks, fn (stdClass $m): bool => $m->opens_at !== null || $m->closes_at !== null)));
    }
}
