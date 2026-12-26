<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Courses\Domain\Events\StudentsEnrolled;
use App\Modules\Courses\Domain\ItemType;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Questions\Application\Contracts\Scenes;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Quién está en cada curso: por persona, por lista o por sección. Matricular dos veces no duplica. */
final readonly class Enrollments implements CourseSeats
{
    public function __construct(private TenantContext $context, private StudentDirectory $students, private Scenes $scenes) {}

    /**
     * @param  list<string>  $studentIds
     * @return int cuántos entraron que no estaban
     */
    public function enroll(string $courseId, array $studentIds, string $how): int
    {
        if ($studentIds === []) {
            return 0;
        }

        return DB::transaction(function () use ($courseId, $studentIds, $how): int {
            $tenant = $this->context->tenantId();
            /** @var list<string> $entered */
            $entered = [];

            foreach (array_chunk(array_values(array_unique($studentIds)), 500) as $chunk) {
                // Quien estaba y salió, vuelve; quien lo probaba, entra del todo; quien está, se queda como está
                /** @var array<string, string> $was */
                $was = DB::table('enrollments')->where('course_id', $courseId)->whereIn('student_id', $chunk)->lockForUpdate()->pluck('status', 'student_id')->all();
                $back = array_keys(array_filter($was, fn (string $status): bool => $status === 'CANCELLED' || $status === 'TRIAL'));
                DB::table('enrollments')->where('course_id', $courseId)->whereIn('student_id', $back)->update(['status' => 'ACTIVE', 'enrolled_at' => now()]);
                $new = array_values(array_diff($chunk, array_keys($was)));
                $new === [] || DB::table('enrollments')->insertOrIgnore(array_map(fn (string $id): array => [
                    'tenant_id' => $tenant, 'course_id' => $courseId, 'student_id' => $id, 'enrolled_at' => now(),
                ], $new));
                array_push($entered, ...$back, ...$new);
            }

            if ($entered !== []) {
                $this->audit('course.enrolled', $courseId, ['how' => $how, 'students' => count($entered)]);
                $title = DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->where('c.id', $courseId)->selectRaw("v.snapshot->'course'->>'title' as title")->value('title');
                $title === null || event(new StudentsEnrolled($courseId, $title, $entered, $how));
            }

            return count($entered);
        });
    }

    /**
     * Pegar una lista de correos o códigos, uno por línea, copiada de Excel.
     *
     * @return array{added: int, unknown: list<string>}
     */
    public function enrollList(string $courseId, string $text): array
    {
        $lines = array_values(array_unique(array_filter(array_map(
            fn (string $line): string => trim((string) preg_replace('/[\t;,].*$/u', '', $line)),
            preg_split('/\R/u', $text) ?: [],
        ), fn (string $line): bool => $line !== '')));
        $found = $this->students->findStudents(array_slice($lines, 0, 2000));

        return [
            'added' => $this->enroll($courseId, array_values(array_filter($found)), 'list'),
            'unknown' => array_keys(array_filter($found, fn (?string $id): bool => $id === null)),
        ];
    }

    /** Sus alumnos de hoy entran ya; los que se agreguen a la sección después, también. */
    public function linkGroup(string $courseId, string $groupId): int
    {
        return DB::transaction(function () use ($courseId, $groupId): int {
            DB::table('course_groups')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'group_id' => $groupId]);

            /** @var list<string> $members */
            $members = DB::table('group_members')->where('group_id', $groupId)->pluck('user_id')->all();

            return $this->enroll($courseId, $members, 'group');
        });
    }

    /** Quitar la sección no saca a nadie: sus alumnos se quitan uno por uno, si hace falta. */
    public function unlinkGroup(string $courseId, string $groupId): void
    {
        DB::table('course_groups')->where('course_id', $courseId)->where('group_id', $groupId)->delete();
    }

    public function letTry(string $courseId, string $studentId, int $freeSections): void
    {
        $trial = ['status' => 'TRIAL', 'free_sections' => $freeSections, 'enrolled_at' => now()];
        if (DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $studentId)->where('status', 'CANCELLED')->update($trial) === 0) {
            DB::table('enrollments')->insertOrIgnore([...$trial, 'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'student_id' => $studentId]);
        }
    }

    public function tried(string $studentId): array
    {
        /** @var list<string> */
        return DB::table('enrollments')->where('student_id', $studentId)->where('status', 'TRIAL')->pluck('course_id')->all();
    }

    public function trying(): array
    {
        return DB::table('enrollments')->where('status', 'TRIAL')->groupBy('course_id')->selectRaw('course_id, count(*) as people')->pluck('people', 'course_id')->map(fn (mixed $n): int => is_numeric($n) ? (int) $n : 0)->all();
    }

    /** Sale del curso; su avance se guarda por si vuelve. */
    public function remove(string $courseId, string $studentId): void
    {
        DB::transaction(function () use ($courseId, $studentId): void {
            if (DB::table('enrollments')->where('course_id', $courseId)->where('student_id', $studentId)->where('status', 'ACTIVE')->update(['status' => 'CANCELLED']) > 0) {
                $this->audit('course.unenrolled', $courseId, ['student' => $studentId]);
            }
        });
    }

    public function brochure(?array $courseIds = null, bool $covers = false, bool $open = false): array
    {
        $courses = [];
        $rows = DB::table('courses as c')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')->when($courseIds !== null, fn ($q) => $q->whereIn('c.id', $courseIds ?? []))->pluck('v.snapshot', 'c.id');
        foreach ($rows as $id => $json) {
            $snapshot = LearnerCourse::decode((string) $json);
            $sections = [];
            foreach ($snapshot['sections'] as $section) {
                $shown = count(array_filter($section['items'], fn (array $i): bool => ! $i['hidden'] && ItemType::from($i['type'])->counts()));
                $shown > 0 && $sections[] = ['title' => (string) $section['title'], 'items' => $shown];
            }
            $courses[(string) $id] = ['id' => (string) $id, 'title' => (string) $snapshot['course']['title'], 'summary' => $snapshot['course']['summary'], 'cover' => $covers ? $snapshot['course']['cover'] ?? null : null, 'sections' => $sections];
        }
        uasort($courses, fn (array $a, array $b): int => strcasecmp(Str::ascii($a['title']), Str::ascii($b['title'])));

        /** @var array<string, array{id: string, title: string, summary: string|null, cover: array<string, mixed>|null, sections: list<array{title: string, items: int}>}> */
        return $covers ? $this->scenes->linked($courses, $open) : $courses;
    }

    /** @return array<int, array<string, mixed>> */
    public function participants(string $courseId): array
    {
        $rows = DB::table('enrollments')->where('course_id', $courseId)->where('status', 'ACTIVE')->get(['id', 'student_id']);
        /** @var list<string> $ids */
        $ids = $rows->pluck('student_id')->all();
        $people = $this->students->describe($ids);
        $snapshot = DB::table('courses')->join('course_versions as v', 'v.id', '=', 'courses.published_version_id')
            ->where('courses.id', $courseId)->value('v.snapshot');
        $decoded = $snapshot === null ? null : LearnerCourse::decode($snapshot);
        $progress = DB::table('enrollment_progress')->where('course_id', $courseId)->get(['enrollment_id', 'item_id'])
            ->groupBy('enrollment_id')->map(fn ($items): array => array_fill_keys($items->pluck('item_id')->all(), true));

        return $rows->map(fn (object $row): array => [
            'id' => $row->student_id, ...($people[$row->student_id] ?? ['first_name' => '', 'last_name' => '', 'email' => null, 'code' => null]),
            'progress' => $decoded === null ? 0 : LearnerCourse::progress($decoded, $progress->get($row->id, [])),
        ])->sortBy(fn (array $p): string => mb_strtolower("{$p['last_name']} {$p['first_name']}"))->values()->all();
    }

    /** @param array<string, mixed> $changes */
    private function audit(string $action, string $courseId, array $changes): void
    {
        DB::table('audit_events')->insert([
            'tenant_id' => $this->context->tenantId(), 'actor_user_id' => $this->context->userId(), 'action' => $action,
            'subject_type' => 'course', 'subject_id' => $courseId, 'changes_json' => json_encode($changes, JSON_THROW_ON_ERROR),
        ]);
    }
}
