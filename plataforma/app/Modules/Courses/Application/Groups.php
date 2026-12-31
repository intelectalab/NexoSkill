<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\CourseSales;
use App\Modules\Courses\Application\Contracts\HandPay;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Secciones de alumnos, como «4.º A 2027». Quien entra a una sección entra a sus cursos. */
final readonly class Groups
{
    public function __construct(private AuditTrail $audit, private TenantContext $context, private StudentDirectory $students, private Enrollments $enrollments, private CourseSales $sales) {}

    /** @return array<int, array<string, mixed>> */
    public function list(): array
    {
        $courses = DB::table('course_groups as g')->join('courses as c', 'c.id', '=', 'g.course_id')->orderBy('c.title')
            ->get(['g.group_id', 'c.id', 'c.title']);
        $sold = $this->sales->inParts(array_values(array_map(strval(...), $courses->pluck('id')->unique()->all())));
        $courses = $courses->groupBy('group_id');

        return DB::table('groups')->leftJoin('group_members as m', 'm.group_id', '=', 'groups.id')
            ->groupBy('groups.id', 'groups.name')->orderBy('groups.name')
            ->get(['groups.id', 'groups.name', DB::raw('count(m.user_id) as members')])
            ->map(fn (object $g): array => [
                'id' => $g->id, 'name' => $g->name, 'members' => (int) $g->members,
                'courses' => $courses->get($g->id)?->map(fn (object $c): array => ['id' => $c->id, 'title' => $c->title, 'in_parts' => $sold[$c->id] ?? null])->values()->all() ?? [],
            ])->values()->all();
    }

    public function create(string $name): string
    {
        $id = (string) Str::uuid7();
        DB::table('groups')->insert(['id' => $id, 'tenant_id' => $this->context->tenantId(), 'name' => $name]);
        $this->audit->note('group.created', 'group', $id, ['name' => $name]);

        return $id;
    }

    public function rename(string $id, string $name): void
    {
        DB::table('groups')->where('id', $id)->update(['name' => $name]);
        $this->audit->note('group.renamed', 'group', $id, ['name' => $name]);
    }

    /** Sus alumnos siguen en los cursos donde ya estaban. */
    public function delete(string $id): void
    {
        $name = DB::table('groups')->where('id', $id)->value('name');
        DB::table('groups')->where('id', $id)->delete();
        $this->audit->note('group.deleted', 'group', $id, ['name' => $name]);
    }

    /** @return array<int, array<string, mixed>> */
    public function members(string $id): array
    {
        /** @var list<string> $ids */
        $ids = DB::table('group_members')->where('group_id', $id)->pluck('user_id')->all();

        return collect($this->students->describe($ids))->map(fn (array $p, string $userId): array => ['id' => $userId, ...$p])
            ->sortBy(fn (array $p): string => mb_strtolower("{$p['last_name']} {$p['first_name']}"))->values()->all();
    }

    /**
     * @param  list<string>  $studentIds
     * @return int cuántos entraron
     */
    public function addMembers(string $id, array $studentIds, HandPay $pay = new HandPay): int
    {
        return DB::transaction(function () use ($id, $studentIds, $pay): int {
            $added = 0;
            foreach (array_chunk(array_values(array_unique($studentIds)), 500) as $chunk) {
                $added += DB::table('group_members')->insertOrIgnore(array_map(fn (string $user): array => [
                    'tenant_id' => $this->context->tenantId(), 'group_id' => $id, 'user_id' => $user,
                ], $chunk));
            }

            foreach (DB::table('course_groups')->where('group_id', $id)->pluck('course_id') as $courseId) {
                $this->enrollments->enroll($courseId, $studentIds, 'group', pay: $pay);
            }

            return $added;
        });
    }

    /** Sale de la sección; de sus cursos, no. */
    public function removeMember(string $id, string $studentId): void
    {
        DB::table('group_members')->where('group_id', $id)->where('user_id', $studentId)->delete();
    }

    /**
     * @return array{added: int, unknown: list<string>}
     */
    public function addList(string $id, string $text, HandPay $pay = new HandPay): array
    {
        $lines = array_values(array_unique(array_filter(array_map(
            fn (string $line): string => trim((string) preg_replace('/[\t;,].*$/u', '', $line)),
            preg_split('/\R/u', $text) ?: [],
        ), fn (string $line): bool => $line !== '')));
        $found = $this->students->findStudents(array_slice($lines, 0, 2000));

        return [
            'added' => $this->addMembers($id, array_values(array_filter($found)), $pay),
            'unknown' => array_keys(array_filter($found, fn (?string $v): bool => $v === null)),
        ];
    }
}
