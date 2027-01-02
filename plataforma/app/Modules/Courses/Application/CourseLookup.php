<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Domain\Events\DraftChanged;
use App\Modules\Courses\Domain\ItemType;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class CourseLookup implements CourseDirectory
{
    public function __construct(private CourseAccess $access, private Clock $clock, private TenantContext $context) {}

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
        $rows = DB::table('resource_questions as q')->join('course_items as i', 'i.id', '=', 'q.resource_id')->where('q.question_id', $questionId)->select(['i.title', 'i.course_id'])
            ->union(DB::table('assessment_items as q')->join('course_items as i', 'i.id', '=', 'q.assessment_id')->where('q.question_id', $questionId)->select(['i.title', 'i.course_id']))
            ->union(DB::table('course_activities')->where('type', 'VIDEO')->whereNotNull('section_id')->whereRaw("settings_json->'pauses' @> ?::jsonb", [json_encode([['question_id' => $questionId]], JSON_THROW_ON_ERROR)])->select(['title', 'course_id']))
            ->union(DB::table('course_activities')->where('type', 'GAME')->whereNotNull('section_id')->whereRaw("settings_json->'questions' @> ?::jsonb", [json_encode([$questionId], JSON_THROW_ON_ERROR)])->select(['title', 'course_id']));

        return array_values(DB::query()->fromSub($rows, 'r')->join('courses as c', 'c.id', '=', 'r.course_id')->orderBy('c.title')->orderBy('r.title')
            ->get(['r.title', 'c.title as course'])->map(fn (object $r): string => "«{$r->title}» de «{$r->course}»")->all());
    }

    public function questionsInUse(array $questionIds): array
    {
        $used = [];
        foreach (array_chunk($questionIds, 1000) as $chunk) {
            $list = '{'.implode(',', $chunk).'}';
            $used = [...$used, ...array_column(DB::select("select q.id from unnest(?::uuid[]) as q(id)
                where exists (select 1 from resource_questions r join course_items i on i.id = r.resource_id where r.question_id = q.id)
                   or exists (select 1 from assessment_items a join course_items i on i.id = a.assessment_id where a.question_id = q.id)
                   or exists (select 1 from mock_area_questions m where m.question_id = q.id)
                   or exists (select 1 from course_activities v where v.type = 'VIDEO' and v.section_id is not null and v.settings_json->'pauses' @> jsonb_build_array(jsonb_build_object('question_id', q.id)))
                   or exists (select 1 from course_activities g where g.type = 'GAME' and g.section_id is not null and g.settings_json->'questions' @> jsonb_build_array(q.id))", [$list]), 'id')];
        }

        /** @var list<string> */
        return $used;
    }

    public function whereUsed(array $questionIds): array
    {
        $mocks = DB::table('mock_area_questions as q')->join('mock_exam_areas as a', 'a.id', '=', 'q.area_id')->join('mock_exams as m', 'm.id', '=', 'a.mock_exam_id')
            ->whereIn('q.question_id', $questionIds)->distinct()->orderBy('m.title')->get(['q.question_id', 'm.title'])->groupBy('question_id');
        $used = [];
        foreach ($questionIds as $id) {
            $places = [...$this->activitiesWith($id), ...$mocks->get($id, collect())->map(fn (stdClass $m): string => "el simulacro «{$m->title}»")->values()->all()];
            $places === [] || $used[$id] = $places;
        }

        return $used;
    }

    public function quizQuestions(): array
    {
        // Un cuestionario quitado del borrador sigue en la versión publicada hasta que se publique de nuevo
        /** @var list<string> */
        return array_values(DB::table('assessment_items as q')->join('course_activities as a', 'a.id', '=', 'q.assessment_id')->whereNotNull('a.section_id')->distinct()->select('q.question_id')->union(
            DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->distinct()
                ->selectRaw("(jsonb_path_query(v.snapshot, '$.sections[*].items[*] ? (@.type == \"QUIZ\").content.questions[*].id') #>> '{}')::uuid"),
        )->pluck('question_id')->all());
    }

    public function examsOf(string $studentId): array
    {
        $courses = DB::table('enrollments')->where('student_id', $studentId)->whereIn('status', Enrollments::INSIDE)->pluck('course_id')->all();
        if ($courses === []) {
            return ['questions' => [], 'topics' => []];
        }
        $areas = DB::table('mock_exam_areas as a')->join('mock_exams as m', 'm.id', '=', 'a.mock_exam_id')->whereIn('m.course_id', $courses)->select('a.id');
        // Del borrador y de lo publicado: uno puede ir por delante del otro
        $published = fn (string $path): Builder => DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->whereIn('c.id', $courses)
            ->selectRaw("(jsonb_path_query(v.snapshot, '$.sections[*].items[*] ? (@.type == \"QUIZ\").content.$path') #>> '{}')::uuid as id");

        /** @var array{questions: list<string>, topics: list<string>} */
        return [
            'questions' => DB::table('assessment_items as q')->join('course_items as i', 'i.id', '=', 'q.assessment_id')->whereIn('i.course_id', $courses)->select('q.question_id as id')
                ->union(DB::table('mock_area_questions')->whereIn('area_id', $areas)->select('question_id as id'))->union($published('questions[*].id'))->pluck('id')->all(),
            'topics' => DB::table('assessments as q')->join('course_items as i', 'i.id', '=', 'q.id')->whereIn('i.course_id', $courses)->whereNotNull('q.selection_json')
                ->selectRaw("(jsonb_array_elements(q.selection_json) ->> 'topic')::uuid as id")
                ->union(DB::table('mock_area_topics')->whereIn('area_id', $areas)->select('skill_id as id'))->union($published('picks[*].topic'))->pluck('id')->all(),
        ];
    }

    public function practiceTopics(array $courseIds): array
    {
        $rows = $courseIds === [] ? [] : DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->whereIn('c.id', $courseIds)->distinct()
            ->selectRaw("c.id, jsonb_path_query(v.snapshot, '$.sections[*].items[*].content.practice.topic_id') #>> '{}' as topic")->get();
        $topics = [];
        foreach ($rows as $row) {
            $row->topic === null || $topics[(string) $row->topic][] = (string) $row->id;
        }

        return $topics;
    }

    public function taught(?string $teacherId = null): array
    {
        /** @var array<string, string> */
        return DB::table('course_teachers as t')->join('courses as c', 'c.id', '=', 't.course_id')->where('t.user_id', $teacherId ?? $this->access->person()->id())
            // Quien estudia un curso no lo dicta, aunque figure en las dos listas
            ->whereNotExists(fn (Builder $q) => $q->from('enrollments as e')->whereColumn('e.course_id', 't.course_id')->whereColumn('e.student_id', 't.user_id')->whereIn('e.status', Enrollments::INSIDE))
            ->orderBy('c.title')->pluck('c.title', 'c.id')->all();
    }

    public function attended(string $studentId, ?string $part = null): array
    {
        $rows = DB::table('enrollments as e')->join('courses as c', 'c.id', '=', 'e.course_id')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')
            ->where('e.student_id', $studentId)->where('e.status', 'ACTIVE')
            ->when($part !== null, fn (Builder $q) => match ($part) {
                'practice' => $q->where('c.has_practice', true),
                'mocks' => $q->where('c.has_mocks', true),
                default => $q->where('c.mode', '<>', 'MOCKS'),
            })
            ->selectRaw("c.id, v.snapshot->'course'->>'title' as title, c.starts_on, c.ends_on, c.access_days, c.after_end, c.after_days, e.enrolled_at, e.restarted_at")->orderBy('title')->get();
        if ($part === 'practice' || $part === 'mocks') {
            // Con el curso sin empezar o ya cerrado, tampoco se abre lo que trae
            $rows = $rows->filter(fn (stdClass $r): bool => $this->clock->dates($r)->lock() === null);
        }

        /** @var array<string, string> */
        return $rows->pluck('title', 'id')->all();
    }

    public function titles(array $courseIds): array
    {
        /** @var array<string, string> */
        return DB::table('courses')->whereIn('id', $courseIds)->pluck('title', 'id')->all();
    }

    public function items(array $itemIds): array
    {
        return DB::table('course_items')->whereIn('id', $itemIds)->get(['id', 'type', 'title'])
            ->mapWithKeys(fn (object $i): array => [$i->id => ['type' => $i->type, 'title' => $i->title]])->all();
    }

    public function published(string $courseId): ?array
    {
        $snapshot = DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->where('c.id', $courseId)->value('v.snapshot');

        return $snapshot === null ? null : LearnerCourse::decode($snapshot);
    }

    public function lastPublished(string $courseId): ?array
    {
        return in_array($this->context->role(), ['STUDENT', 'PARENT'], true) ? $this->published($courseId) : LastVersion::get($courseId)['snapshot'] ?? null;
    }

    public function recheck(string $courseId): void
    {
        DB::table('courses')->where('id', $courseId)->whereNotNull('publish_problem')->exists() && $this->touch($courseId);
    }

    public function sharedWith(string $studentId): array
    {
        return $this->access->editableOf($studentId);
    }

    public function students(string $courseId): array
    {
        /** @var list<string> */
        return DB::table('enrollments')->where('course_id', $courseId)->where('status', 'ACTIVE')->pluck('student_id')->all();
    }

    public function teachers(array $courseIds): array
    {
        $teachers = [];
        foreach (DB::table('course_teachers')->whereIn('course_id', $courseIds)->get(['user_id', 'course_id']) as $row) {
            $teachers[(string) $row->user_id][] = (string) $row->course_id;
        }

        return $teachers;
    }

    public function showsImage(string $fileId): bool
    {
        $like = "%$fileId%";

        return DB::table('courses')->whereRaw('cover::text like ?', [$like])->exists()
            || DB::table('course_resources')->where('type', ItemType::Slides->value)->whereRaw('content_json::text like ?', [$like])->exists()
            || DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->whereRaw('v.snapshot::text like ?', [$like])->exists();
    }

    public function hasRanking(string $courseId): bool
    {
        $level = DB::table('courses')->where('id', $courseId)->where('has_ranking', true)->where('has_practice', true)
            ->selectRaw("coalesce(level, (select level from tenant_settings limit 1), 'SCHOOL') as level")->value('level');

        return $level !== null && ! in_array($level, ['KINDER', 'PRIMARY'], true);
    }

    public function touch(string $courseId): void
    {
        // La hora de la base, con microsegundos: se compara con la de la publicación
        DB::table('courses')->where('id', $courseId)->update(['draft_changed_at' => DB::raw('clock_timestamp()')]);
        event(new DraftChanged($courseId));
    }
}
