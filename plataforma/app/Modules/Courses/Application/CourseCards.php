<?php

declare(strict_types=1);

namespace App\Modules\Courses\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Questions\Application\Contracts\Scenes;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Los cursos como los ve quien los arma, con cómo va su grupo. */
final readonly class CourseCards
{
    public function __construct(private StudentDirectory $people, private Scenes $scenes, private Clock $clock) {}

    /**
     * @param  string|null  $teacherId  solo los que dicta; null: todos
     * @param  string|null  $except  el curso que ya se tiene abierto
     * @param  array{state?: string, category?: string}  $only  OPEN: los que no terminaron; ACTIVE, DRAFT, OVER o WEB, los de la página pública. Una categoría incluye las que tiene dentro
     * @return array{data: array<int, array<string, mixed>>, total: int} total: cuántos hay, aunque no quepan todos
     */
    public function of(string $text, ?string $teacherId, bool $templates = false, ?string $except = null, int $limit = 200, bool $templatesFirst = false, array $only = [], int $page = 1): array
    {
        $category = $only['category'] ?? '';
        $found = DB::table('courses as c')
            ->when($templates, fn (Builder $q) => $q->where('c.is_template', true))
            ->when($except !== null, fn (Builder $q) => $q->where('c.id', '<>', $except))
            ->when($teacherId !== null, fn (Builder $q) => $q->whereExists(fn (Builder $t) => $t->from('course_teachers')->whereColumn('course_teachers.course_id', 'c.id')->where('course_teachers.user_id', $teacherId)))
            ->whereAny(['c.title', 'c.short_name'], 'ilike', '%'.addcslashes($text, '%_\\').'%')
            ->when($category !== '', fn (Builder $q) => $q->where(fn (Builder $w) => $w->where('c.category', $category)
                ->orWhereIn('c.category', fn (Builder $k) => $k->from('course_categories as k')->join('course_categories as m', 'm.id', '=', 'k.parent_id')->where('m.name', $category)->select('k.name'))))
            ->when($only['state'] ?? null, fn (Builder $q, string $state) => $this->being($q, $state));
        $total = $found->clone()->count();
        $rows = $found->leftJoin('course_versions as v', 'v.id', '=', 'c.published_version_id')->when($templatesFirst, fn (Builder $q) => $q->orderByDesc('c.is_template'))->orderBy('c.title')->orderBy('c.id')->forPage($page, $limit)
            ->get(['c.id', 'c.title', 'c.short_name', 'c.is_template', 'c.is_public', 'c.is_featured', 'c.summary', 'c.level', 'c.category', 'c.cover', 'c.drawing', 'c.world', 'c.status', 'c.starts_on', 'c.ends_on', 'c.publish_at', 'c.draft_changed_at', 'v.published_at',
                // Lo obligatorio que se ve, sin traer el curso entero
                DB::raw("(select coalesce(json_agg(i->>'id'), '[]') from jsonb_path_query(v.snapshot, '$.sections[*].items[*] ? (@.required == true && @.hidden == false)') as i) as required"),
                DB::raw('(select count(*) from course_sections s where s.course_id = c.id) as sections'),
                DB::raw('(select count(*) from course_items i where i.course_id = c.id and i.section_id is not null) as items')]);
        /** @var list<string> $ids */
        $ids = $rows->pluck('id')->all();
        $inside = DB::table('enrollments')->whereIn('course_id', $ids)->where('status', 'ACTIVE')->groupBy('course_id')->selectRaw('course_id, count(*) as people')->pluck('people', 'course_id');
        $done = DB::table('enrollment_progress as p')->join('enrollments as e', 'e.id', '=', 'p.enrollment_id')->whereIn('e.course_id', $ids)->where('e.status', 'ACTIVE')
            ->groupBy('e.course_id', 'p.item_id')->selectRaw('e.course_id, p.item_id, count(*) as people')->get()->groupBy('course_id');
        $teachers = DB::table('course_teachers')->whereIn('course_id', $ids)->get(['course_id', 'user_id'])->groupBy('course_id');
        $names = $this->people->describe(array_values($teachers->flatten()->pluck('user_id')->unique()->all()));
        $covers = $this->scenes->linked($rows->whereNotNull('cover')->map(fn (stdClass $c): mixed => json_decode($c->cover, true))->values()->all());
        $covers = array_combine($rows->whereNotNull('cover')->pluck('id')->all(), $covers);
        $today = $this->clock->today();

        return ['total' => $total, 'data' => $rows->map(fn (stdClass $c): array => [
            'id' => $c->id, 'cover' => $covers[$c->id] ?? null, 'drawing' => $c->drawing, 'world' => $c->world, 'title' => $c->title, 'short_name' => $c->short_name, 'is_template' => $c->is_template, 'is_public' => $c->is_public, 'is_featured' => $c->is_featured, 'summary' => $c->summary, 'level' => $c->level, 'category' => $c->category,
            'students' => (int) ($inside[$c->id] ?? 0), 'sections' => (int) $c->sections, 'items' => (int) $c->items, 'starts_on' => $c->starts_on, 'ends_on' => $c->ends_on, 'publish_at' => $c->publish_at,
            'teachers' => ($teachers->get($c->id) ?? collect())->map(fn (stdClass $t): string => trim(($names[$t->user_id]['first_name'] ?? '').' '.($names[$t->user_id]['last_name'] ?? '')))->values()->all(),
            'progress' => self::average((array) json_decode((string) $c->required, true), $done->get($c->id), (int) ($inside[$c->id] ?? 0)),
            'published' => $c->published_at !== null, 'has_changes' => $c->published_at === null || $c->draft_changed_at > $c->published_at,
            'state' => match (true) {
                $c->status === 'ARCHIVED', $c->ends_on !== null && $today > $c->ends_on => 'OVER',
                $c->published_at === null => 'DRAFT',
                default => 'ACTIVE',
            },
            'archived' => $c->status === 'ARCHIVED',
        ])->values()->all()];
    }

    /** ¿Tiene alguno, aunque el filtro no muestre ninguno? */
    public function any(?string $teacherId): bool
    {
        return $teacherId === null ? DB::table('courses')->exists() : DB::table('course_teachers')->where('user_id', $teacherId)->exists();
    }

    /** Las mismas reglas con que cada tarjeta dice cómo está. */
    private function being(Builder $query, string $state): Builder
    {
        if ($state === 'OVER') {
            return $query->where(fn (Builder $w) => $w->where('c.status', 'ARCHIVED')->orWhere('c.ends_on', '<', $this->clock->today()));
        }
        $query->where('c.status', '<>', 'ARCHIVED')->where(fn (Builder $w) => $w->whereNull('c.ends_on')->orWhere('c.ends_on', '>=', $this->clock->today()));

        return match ($state) {
            'DRAFT' => $query->whereNull('c.published_version_id'),
            'ACTIVE' => $query->whereNotNull('c.published_version_id'),
            'WEB' => $query->whereNotNull('c.published_version_id')->where('c.is_public', true),
            default => $query,
        };
    }

    /**
     * Cuánto lleva el grupo en promedio, o null si no hay a quién medir.
     *
     * @param  array<array-key, mixed>  $required
     * @param  Collection<int, stdClass>|null  $done
     */
    private static function average(array $required, ?Collection $done, int $people): ?int
    {
        return $required === [] || $people === 0 ? null : intdiv(100 * (int) ($done?->whereIn('item_id', $required)->sum('people') ?? 0), count($required) * $people);
    }
}
