<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Questions\Application\Contracts\QuestionCatalog;
use App\Modules\Questions\Domain\FormulaText;
use App\Modules\Questions\Domain\Game;
use App\Modules\Questions\Domain\KindCatalog;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;

/** @phpstan-type Filter array{q: string, topic: string|null, subs: bool, kind: string|null, level: int|null, status: string|null} */
final readonly class QuestionList implements QuestionCatalog
{
    private const int PAGE = 30;

    /** Con qué se reconoce en una lista. En estos dos tipos el enunciado suele ser el mismo: se le suma lo que sigue. */
    private const string TITLE = "concat_ws(' ', v.prompt_json->>'stem', case v.kind
        when 'tf' then v.prompt_json->'statements'->0->>'text'
        when 'drag_words' then jsonb_path_query_first(v.prompt_json::jsonb, '$.segments[*] ? (@.type() == \"string\")') #>> '{}' end)";

    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseDirectory $courses, private Banks $banks, private QuestionImages $images) {}

    /**
     * Las que cumplen un filtro. En el banco de un curso entran también las que trajo del general.
     * Con «subs», la categoría incluye las que tiene dentro. El nivel 0 son las que no tienen.
     *
     * @param  Filter  $filter
     */
    public function matching(string $bankId, array $filter): Builder
    {
        $course = $this->banks->authorize($bankId);
        $brought = fn (Builder $q): Builder => $q->from('course_bank_questions as cb')->whereColumn('cb.question_id', 'q.id')->where('cb.course_id', $course);
        $like = '%'.addcslashes($filter['q'], '%_\\').'%';

        return $this->banks->withoutTheirExams(DB::table('questions as q'))->join('skills as t', 't.id', '=', 'q.skill_id')
            // La última versión, publicada o no: es la que el docente está escribiendo
            ->join('question_versions as v', fn (JoinClause $j) => $j->on('v.question_id', '=', 'q.id')
                ->whereRaw('v.version_number = (select max(x.version_number) from question_versions x where x.tenant_id = v.tenant_id and x.question_id = v.question_id)'))
            ->where(fn (Builder $w) => $course === null ? $w->where('t.bank_id', $bankId) : $w->where('t.bank_id', $bankId)->orWhereExists($brought))
            ->when($filter['q'] !== '', fn (Builder $w) => $w->where(fn (Builder $o) => $o->whereLike(DB::raw(self::TITLE), $like)->orWhereLike('t.title', $like)))
            ->when($filter['topic'], fn (Builder $w, string $v) => $w->whereIn('q.skill_id', $filter['subs'] ? $this->banks->branch([$v]) : [$v]))
            ->when($filter['kind'], fn (Builder $w, string $v) => $w->where('v.kind', $v))
            ->when($filter['level'] !== null, fn (Builder $w) => $w->where('q.complexity_level', $filter['level'] ?: null))
            ->when($filter['status'], fn (Builder $w, string $v) => $w->where('q.status', $v), fn (Builder $w) => $w->where('q.status', '<>', 'ARCHIVED'));
    }

    /**
     * @param  Filter  $filter
     * @return array{data: list<array<string, mixed>>, meta: array{total: int, page: int, pages: int, drafts: int}}
     */
    public function page(string $bankId, array $filter, int $page): array
    {
        $course = $this->banks->authorize($bankId);
        $query = $this->matching($bankId, $filter);
        $total = (clone $query)->count();
        $pages = max(1, (int) ceil($total / self::PAGE));
        $page = min($page, $pages);
        // Cuántas de las que cumplen el filtro esperan publicarse y las puede publicar esta persona
        $drafts = $this->mine($bankId, $course, (clone $query))->where('q.status', 'DRAFT')->count();
        $rows = $query->orderByDesc('q.created_at')->orderBy('q.id')->forPage($page, self::PAGE)
            ->get(['q.id', 'q.skill_id', 'q.complexity_level', 'q.status', 'q.created_by', 't.title as topic', 't.bank_id', 'v.kind', 'v.is_frozen', DB::raw(self::TITLE.' as stem'), DB::raw("v.prompt_json->'figures'->0 as figure")]);
        $figures = $this->images->linked($rows->whereNotNull('figure')->mapWithKeys(fn (object $q): array => [$q->id => json_decode($q->figure, true)])->all(), $this->person->id());

        $paths = $rows->isEmpty() ? [] : array_column($this->banks->tree($bankId), 'path', 'id');

        return ['data' => array_values($rows->map(fn (object $q): array => [
            'id' => $q->id, 'kind' => $q->kind, 'stem' => $q->stem, 'figure' => $figures[$q->id]['image']['url'] ?? null, 'topic' => $q->topic, 'path' => $paths[$q->skill_id] ?? $q->topic, 'level' => $q->complexity_level, 'status' => $q->status,
            'has_changes' => $q->status === 'PUBLISHED' && ! $q->is_frozen,
            'brought' => $q->bank_id !== $bankId,
            'can_change' => $q->bank_id === $bankId
                ? $this->banks->canChange($course, $q->created_by)
                : $this->banks->canChange(null, $q->created_by),
        ])->all()), 'meta' => ['total' => $total, 'page' => $page, 'pages' => $pages, 'drafts' => $drafts]];
    }

    /** Solo las de este banco que esta persona puede cambiar. */
    public function mine(string $bankId, ?string $course, Builder $query): Builder
    {
        return $query->where('t.bank_id', $bankId)
            ->when($course === null && ! $this->person->isAdministrator(), fn (Builder $w) => $w->where('q.created_by', $this->person->id()));
    }

    public function textProblem(string $text): ?string
    {
        return FormulaText::problem($text);
    }

    public function usable(string $courseId, array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        return DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
            ->join('question_versions as v', 'v.id', '=', 'q.current_version_id')
            ->whereIn('q.id', $ids)->where('q.status', 'PUBLISHED')->where(fn (Builder $w) => $w->whereNull('b.course_id')->orWhere('b.course_id', $courseId))
            ->get(['q.id', 'v.kind', DB::raw(self::TITLE.' as stem')])
            ->mapWithKeys(fn (object $q): array => [$q->id => ['id' => $q->id, 'kind' => $q->kind, 'stem' => $q->stem]])->all();
    }

    /**
     * Lo que dicen sus opciones, para saber si caben en fichas. No dice cuál es la correcta.
     *
     * @param  list<string>  $ids
     * @return list<array{kind: string, options: list<array{text: string}>}>
     */
    public function options(string $courseId, array $ids): array
    {
        return array_values(DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
            ->join('question_versions as v', 'v.id', '=', 'q.current_version_id')
            ->whereIn('q.id', $ids)->whereIn('v.kind', ['single', 'multi'])->where(fn (Builder $w) => $w->whereNull('b.course_id')->orWhere('b.course_id', $courseId))
            ->get(['v.kind', DB::raw("v.prompt_json->'options' as options")])
            ->map(fn (object $q): array => ['kind' => (string) $q->kind, 'options' => array_map(fn (array $o): array => ['text' => (string) $o['text']], array_values(json_decode($q->options ?? '[]', true)))])->all());
    }

    public function describe(array $ids): array
    {
        return $ids === [] ? [] : DB::table('questions as q')->join('question_versions as v', 'v.id', '=', 'q.current_version_id')->whereIn('q.id', $ids)
            ->get(['q.id', 'v.kind', DB::raw(self::TITLE.' as stem')])
            ->mapWithKeys(fn (object $q): array => [$q->id => ['id' => $q->id, 'kind' => $q->kind, 'stem' => $q->stem]])->all();
    }

    /**
     * Con qué se reconoce cada una, publicada o no.
     *
     * @param  list<string>  $ids
     * @return array<string, string>
     */
    public function stems(array $ids): array
    {
        /** @var array<string, string> */
        return $ids === [] ? [] : DB::table('question_versions as v')->whereIn('v.question_id', $ids)->orderBy('v.version_number')
            ->pluck(DB::raw(self::TITLE.' as stem'), 'v.question_id')->all();
    }

    public function bring(string $courseId, array $ids): void
    {
        $this->courses->authorize($courseId);
        $general = $this->banks->withoutTheirExams(DB::table('questions as q'))->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
            ->whereIn('q.id', $ids)->whereNull('b.course_id')->where('q.status', 'PUBLISHED')->pluck('q.id')->all();

        DB::table('course_bank_questions')->insertOrIgnore(array_map(fn (string $id): array => [
            'tenant_id' => $this->context->tenantId(), 'course_id' => $courseId, 'question_id' => $id, 'added_by' => $this->person->id(),
        ], $general));
    }

    public function kinds(): int
    {
        return count(KindCatalog::codes());
    }

    public function fitsInVideo(string $kind): bool
    {
        return ! KindCatalog::get($kind) instanceof Game;
    }

    public function writtenBy(string $personId): int
    {
        return DB::table('questions')->where('created_by', $personId)->where('status', '<>', 'ARCHIVED')->count();
    }
}
