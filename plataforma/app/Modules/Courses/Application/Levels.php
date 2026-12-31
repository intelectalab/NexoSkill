<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\Level;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class Levels implements ChildClassrooms
{
    public function __construct(private TenantContext $context, private CurrentPerson $person) {}

    /** El nivel que vale en un curso: el suyo o, si no eligió, el de la institución. */
    public function isKinder(?string $courseLevel): bool
    {
        return ($courseLevel ?? DB::table('tenant_settings')->value('level')) === Level::Kinder->value;
    }

    /** @return list<string> los que eligieron un aspecto propio y siguen en uso */
    public function used(): array
    {
        /** @var list<string> */
        return $this->context->elevate(fn (): array => DB::table('courses')->whereNotNull('level')->where('status', '<>', 'ARCHIVED')->distinct()->orderBy('level')->pluck('level')->all());
    }

    public function manageable(): array
    {
        $kinder = $this->isKinder(null);
        $linked = DB::table('course_groups as g')->join('courses as c', 'c.id', '=', 'g.course_id')->get(['g.group_id', 'c.id', 'c.level'])->groupBy('group_id');
        $mine = $this->person->isAdministrator() ? null : DB::table('course_teachers')->where('user_id', $this->person->id())->pluck('course_id')->all();

        /** @var array<string, string> */
        return DB::table('groups')->orderBy('name')->pluck('name', 'id')->filter(function (string $name, string $id) use ($kinder, $linked, $mine): bool {
            $courses = $linked->get($id) ?? collect();

            return ($kinder || $courses->isNotEmpty())
                && $courses->every(fn (stdClass $c): bool => $c->level === null ? $kinder : $c->level === Level::Kinder->value)
                && ($mine === null || $courses->whereIn('id', $mine)->isNotEmpty());
        })->all();
    }

    public function rooms(): array
    {
        $names = $this->manageable();
        $courses = DB::table('course_groups')->whereIn('group_id', array_keys($names))->get(['group_id', 'course_id'])->groupBy('group_id');
        $children = DB::table('group_members')->whereIn('group_id', array_keys($names))->get(['group_id', 'user_id'])->groupBy('group_id');
        $rooms = [];
        foreach ($names as $id => $name) {
            /** @var list<string> $in */
            $in = ($courses->get($id) ?? collect())->pluck('course_id')->values()->all();
            /** @var list<string> $who */
            $who = ($children->get($id) ?? collect())->pluck('user_id')->values()->all();
            $rooms[] = ['id' => $id, 'name' => $name, 'courses' => $in, 'children' => $who];
        }

        return $rooms;
    }

    public function isChild(string $studentId): bool
    {
        // Se pregunta al ingresar, cuando la base todavía no sabe quién es
        return $this->context->elevate(function () use ($studentId): bool {
            $kinder = $this->isKinder(null);
            $levels = DB::table('enrollments as e')->join('courses as c', 'c.id', '=', 'e.course_id')->join('course_versions as v', 'v.id', '=', LastVersion::ofCourse())
                ->where('e.student_id', $studentId)->where('e.status', 'ACTIVE')->where('c.mode', '<>', 'MOCKS')->selectRaw("v.snapshot->'course'->>'level' as level")->pluck('level');

            return $levels->isEmpty() ? $kinder : $levels->every(fn (?string $level): bool => $level === null ? $kinder : $level === Level::Kinder->value);
        });
    }

    public function children(array $studentIds): array
    {
        return $studentIds === [] || $this->context->elevate(fn (): bool => $this->isKinder(null)) ? $studentIds : $this->context->elevate(function () use ($studentIds): array {
            // En una institución que no es de kinder: el que solo lleva cursos de kinder
            /** @var list<string> */
            return DB::table('enrollments as e')->join('courses as c', 'c.id', '=', 'e.course_id')->join('course_versions as v', 'v.id', '=', 'c.published_version_id')
                ->whereRaw('e.student_id = any(?::uuid[])', ['{'.implode(',', $studentIds).'}'])->where('e.status', 'ACTIVE')->where('c.mode', '<>', 'MOCKS')
                ->groupBy('e.student_id')->havingRaw("bool_and(coalesce(v.snapshot->'course'->>'level', '') = ?)", [Level::Kinder->value])->pluck('e.student_id')->all();
        });
    }

    public function isKeptFromPrices(string $studentId): bool
    {
        return $this->context->elevate(fn (): bool => DB::table('tenant_settings')->value('level') === Level::Primary->value) || $this->isChild($studentId);
    }

    public function roomsOf(string $studentId): array
    {
        // El niño no puede leer las secciones: solo se le dice cómo se llama la suya
        /** @var array<string, string> */
        return $this->context->elevate(fn (): array => DB::table('group_members as m')->join('groups as g', 'g.id', '=', 'm.group_id')
            ->where('m.user_id', $studentId)->orderBy('g.name')->pluck('g.name', 'g.id')->all());
    }

    public function isKinderCourse(string $courseId): bool
    {
        return $this->kinderOf([$courseId]) !== [];
    }

    public function kinderOf(array $courseIds): array
    {
        $kinder = $this->isKinder(null);

        /** @var list<string> */
        return DB::table('courses')->whereIn('id', $courseIds)->where(fn (Builder $q) => $q->where('level', Level::Kinder->value)->when($kinder, fn (Builder $w) => $w->orWhereNull('level')))->pluck('id')->all();
    }
}
