<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseStanding;
use App\Modules\Courses\Domain\ItemType;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class Standings implements CourseStanding
{
    public function __construct(private CourseAccess $access) {}

    public function followed(): array
    {
        return self::titled($this->access->person()->isAdministrator() ? null : $this->access->person()->id());
    }

    public function published(): array
    {
        return self::titled(null);
    }

    public function items(array $courseIds): array
    {
        $items = [];
        foreach ($this->snapshots($courseIds) as $courseId => $snapshot) {
            foreach (self::visible($snapshot) as $item) {
                if ($item['type'] !== ItemType::Text->value) {
                    $items[] = ['course_id' => $courseId, 'id' => $item['id'], 'title' => $item['title'], 'type' => $item['type'], 'section' => $item['section'], 'required' => $item['required'],
                        'opens_at' => $item['opens_at'], 'closes_at' => $item['closes_at'], 'due_at' => $item['type'] === ItemType::Task->value ? $item['content']['due_at'] ?? null : null, 'groups' => $item['groups'] ?? null];
                }
            }
        }

        return $items;
    }

    public function seenBy(string $studentId, array $items): array
    {
        $mine = array_filter(array_column($items, 'groups')) === [] ? [] : Audience::groupsOf($studentId);

        return array_values(array_filter($items, fn (array $i): bool => Audience::sees($i['groups'], $mine)));
    }

    public function among(?array $groups, array $studentIds): array
    {
        /** @var list<string> */
        return $groups === null ? $studentIds : DB::table('group_members')->whereIn('group_id', $groups)->whereIn('user_id', $studentIds)->distinct()->pluck('user_id')->all();
    }

    public function of(string $courseId, ?string $studentId = null): array
    {
        $required = $this->required($courseId);
        $people = DB::table('enrollments')->where('course_id', $courseId)->where('status', 'ACTIVE')->when($studentId !== null, fn ($q) => $q->where('student_id', $studentId))->get(['id', 'student_id', 'enrolled_at']);
        $done = DB::table('enrollment_progress')->where('course_id', $courseId)->when($studentId !== null, fn ($q) => $q->where('user_id', $studentId))->get(['enrollment_id', 'item_id'])->groupBy('enrollment_id');

        return array_values($people->map(function (stdClass $e) use ($done, $required): array {
            /** @var list<string> $mine */
            $mine = $done->get($e->id, new Collection)->pluck('item_id')->values()->all();
            $finished = count(array_intersect($required, $mine));

            return ['student_id' => $e->student_id, 'enrolled_at' => $e->enrolled_at, 'done' => $mine, 'finished' => $finished, 'required' => count($required),
                'percent' => $required === [] ? 0 : intdiv(100 * $finished, count($required))];
        })->all());
    }

    public function about(array $courseIds): array
    {
        $usual = DB::table('tenant_settings')->value('level');

        return array_map(fn (stdClass $c): array => ['level' => $c->level ?? $usual, 'mode' => $c->mode],
            DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->whereIn('c.id', $courseIds)->selectRaw("c.id, v.snapshot->'course'->>'level' as level, c.mode")->get()->keyBy('id')->all());
    }

    public function enrolledSince(string $at): array
    {
        /** @var list<object{at: string, value: int}> */
        return DB::table('enrollments')->whereIn('status', ['ACTIVE', 'PAUSED'])->where('enrolled_at', '>=', $at)->selectRaw('enrolled_at as at, 1 as value')->get()->all();
    }

    public function groups(string $courseId): array
    {
        return array_values(DB::table('course_groups as c')->join('groups as g', 'g.id', '=', 'c.group_id')->where('c.course_id', $courseId)->orderBy('g.name')->get(['g.id', 'g.name'])
            ->map(fn (stdClass $g): array => ['id' => $g->id, 'name' => $g->name])->all());
    }

    public function finishedSince(string $courseId, array $studentIds, string $at): array
    {
        /** @var list<object{at: string, value: int}> */
        return DB::table('enrollment_progress')->where('course_id', $courseId)->whereIn('user_id', $studentIds)->where('completed_at', '>=', $at)->selectRaw('completed_at as at, 1 as value')->get()->all();
    }

    public function daysToFinish(string $courseId, array $studentIds): array
    {
        $required = $this->required($courseId);
        if ($required === [] || $studentIds === []) {
            return [];
        }

        /** @var array<string, int> */
        return DB::table('enrollments as e')->join('enrollment_progress as p', 'p.enrollment_id', '=', 'e.id')->where('e.course_id', $courseId)->where('e.status', 'ACTIVE')->whereIn('e.student_id', $studentIds)->whereIn('p.item_id', $required)
            ->groupBy('e.id', 'e.student_id', 'e.enrolled_at', 'e.restarted_at')->havingRaw('count(distinct p.item_id) = ?', [count($required)])
            ->selectRaw('e.student_id, greatest(1, ceil(extract(epoch from max(p.completed_at) - coalesce(e.restarted_at, e.enrolled_at)) / 86400))::int as days')->pluck('days', 'student_id')->all();
    }

    public function labels(array $courseIds): array
    {
        $teachers = DB::table('course_teachers')->whereIn('course_id', $courseIds)->get(['course_id', 'user_id'])->groupBy('course_id');

        return DB::table('courses')->whereIn('id', $courseIds)->get(['id', 'category'])->mapWithKeys(fn (stdClass $c): array => [$c->id => [
            'category' => $c->category, 'teachers' => array_values(($teachers->get($c->id) ?? new Collection)->pluck('user_id')->all())]])->all();
    }

    public function coursesByTeacher(): array
    {
        /** @var array<string, int> */
        return DB::table('course_teachers')->groupBy('user_id')->selectRaw('user_id, count(*)::int as total')->pluck('total', 'user_id')->all();
    }

    /** @return list<string> lo que hay que terminar en la versión publicada */
    private function required(string $courseId): array
    {
        $snapshot = $this->snapshots([$courseId])[$courseId] ?? null;

        return array_column(array_filter($snapshot === null ? [] : self::visible($snapshot), fn (array $i): bool => $i['required']), 'id');
    }

    /** @return array<string, string> */
    private static function titled(?string $teacherId): array
    {
        /** @var array<string, string> */
        return DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')
            ->when($teacherId !== null, fn ($q) => $q->whereIn('c.id', fn ($t) => $t->select('course_id')->from('course_teachers')->where('user_id', $teacherId)))
            ->selectRaw("c.id, v.snapshot->'course'->>'title' as title")->orderBy('title')->pluck('title', 'id')->all();
    }

    /**
     * @param  list<string>  $courseIds
     * @return array<string, array<string, mixed>>
     */
    private function snapshots(array $courseIds): array
    {
        return DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->whereIn('c.id', $courseIds)->pluck('v.snapshot', 'c.id')
            ->map(fn (string $s): array => LearnerCourse::decode($s))->all();
    }

    /**
     * @param  array<string, mixed>  $snapshot
     * @return list<array<string, mixed>>
     */
    private static function visible(array $snapshot): array
    {
        $items = [];
        foreach ($snapshot['sections'] ?? [] as $section) {
            foreach ($section['items'] as $item) {
                if (! $item['hidden']) {
                    $items[] = [...$item, 'section' => $section['title']];
                }
            }
        }

        return $items;
    }
}
