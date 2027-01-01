<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Questions\Application\Contracts\PracticeBank;
use App\Shared\Tenancy\TenantContext;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

final readonly class RunPractice implements PracticeBank
{
    private const int HISTORY = 20;

    public function __construct(private TenantContext $context, private PracticeQuestions $bank, private Attempts $attempts, private CourseDirectory $courses) {}

    public function topics(array $courseIds, bool $all = false): array
    {
        return $this->asServer(function () use ($courseIds, $all): array {
            $levels = ($all ? $this->bank->query($courseIds) : $this->bank->forStudent($courseIds))->groupBy('t.id', 'q.complexity_level')->selectRaw('t.id, q.complexity_level, count(*) as n')->get()->groupBy('id');
            $ids = $levels->keys()->all();
            $before = DB::table('skill_prerequisites')->whereIn('skill_id', $ids)->get(['skill_id', 'prerequisite_skill_id'])->groupBy('skill_id');
            // Una del banco general que el docente trajo a su curso trae su tema
            $brought = DB::table('course_bank_questions as cb')->join('questions as q', 'q.id', '=', 'cb.question_id')->whereIn('cb.course_id', $courseIds)
                ->whereIn('q.skill_id', $ids)->distinct()->get(['q.skill_id', 'cb.course_id'])->groupBy('skill_id');
            // Y el que un curso manda practicar es también de ese curso
            $asked = $this->courses->practiceTopics($courseIds);

            return DB::table('skills as t')->join('question_banks as b', 'b.id', '=', 't.bank_id')->whereIn('t.id', $ids)
                ->orderBy('t.unit_title')->orderBy('t.order_index')->orderBy('t.title')->get(['t.id', 't.unit_title', 't.title', 'b.course_id', DB::raw(Banks::PATH)])
                ->mapWithKeys(fn (stdClass $t): array => [$t->id => [
                    'id' => $t->id, 'unit' => $t->unit_title, 'title' => $t->title, 'path' => $t->path, 'course_id' => $t->course_id,
                    'brought_by' => array_values(array_unique([...$brought->get($t->id)?->pluck('course_id')->all() ?? [], ...$asked[$t->id] ?? []])),
                    'before' => array_values($before->get($t->id)?->pluck('prerequisite_skill_id')->all() ?? []),
                    'levels' => array_values($levels->get($t->id)?->pluck('complexity_level')->sort()->all() ?? []),
                    'questions' => (int) $levels->get($t->id)?->sum('n'),
                ]])->all();
        });
    }

    public function withoutLevel(array $courseIds): int
    {
        return $this->asServer(fn (): int => $this->bank->withoutLevel($courseIds));
    }

    public function concept(string $topicId): string
    {
        return (string) $this->asServer(fn (): ?string => DB::table('skills')->where('id', $topicId)->value('concept_text'));
    }

    public function usable(array $questionIds, array $courseIds): array
    {
        return $this->asServer(fn (): array => $this->bank->forStudent($courseIds)->whereIn('q.id', $questionIds)
            ->get(['q.id', 'q.skill_id', 't.title', 'q.complexity_level', DB::raw("v.prompt_json->>'stem' as stem")])
            ->mapWithKeys(fn (stdClass $q): array => [$q->id => ['id' => $q->id, 'topic_id' => $q->skill_id, 'topic' => $q->title, 'level' => $q->complexity_level, 'stem' => $q->stem]])->all());
    }

    public function start(string $studentId, string $topicId, int $level, array $courseIds, array $pending, array $due, array $known, int $size): string
    {
        return $this->asServer(function () use ($studentId, $topicId, $level, $courseIds, $pending, $due, $known, $size): string {
            $scope = ['mode' => 'PRACTICE', 'skill_id' => $topicId, 'level' => $level];
            if (($open = $this->unfinished($studentId, $scope)) !== null) {
                return $open;
            }
            $last = DB::table('submission_items as i')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')
                ->where('i.user_id', $studentId)->whereNotNull('i.answered_at')->groupBy('v.question_id')->selectRaw('v.question_id, max(i.answered_at) as at');
            $from = fn (): Builder => $this->bank->forStudent($courseIds)->leftJoinSub($last, 'l', 'l.question_id', '=', 'q.id')->select(['q.id', 'v.id as version_id', 'v.max_points', 'l.at']);
            unset($known[$topicId]);
            $before = $due === [] && $known === [] ? collect() : $from()->where('q.skill_id', '<>', $topicId)->where(function (Builder $q) use ($due, $known): void {
                $q->whereIn('q.id', $due);
                foreach ($known as $topic => $levels) {
                    $q->orWhere(fn (Builder $w) => $w->where('q.skill_id', $topic)->whereIn('q.complexity_level', $levels));
                }
            })->get()->shuffle()->sortBy(fn (stdClass $q): array => [in_array($q->id, $due, true) ? 0 : 1, $q->at ?? ''])->take((int) ceil($size / 3))->values();
            $now = $from()->where('q.skill_id', $topicId)->where('q.complexity_level', $level)->get()
                ->shuffle()->sortBy(fn (stdClass $q): array => [in_array($q->id, $due, true) ? 0 : (in_array($q->id, $pending, true) ? 1 : 2), $q->at ?? ''])->take($size - $before->count())->values();

            return $this->create($studentId, $scope, $now->isEmpty() ? $now : self::mixed($now, $before));
        });
    }

    public function startDrill(string $studentId, array $questionIds, int $size): string
    {
        return $this->asServer(function () use ($studentId, $questionIds, $size): string {
            $scope = ['mode' => 'ERROR_DRILL'];
            $rows = DB::table('questions as q')->join('question_versions as v', 'v.id', '=', 'q.current_version_id')->whereIn('q.id', $questionIds)
                ->get(['q.id', 'v.id as version_id', 'v.max_points'])->sortBy(fn (stdClass $q): int|false => array_search($q->id, $questionIds, true))->take($size);

            return $this->unfinished($studentId, $scope) ?? $this->create($studentId, $scope, $rows);
        });
    }

    public function open(string $studentId, string $practiceId): array
    {
        return $this->asServer(function () use ($studentId, $practiceId): array {
            $practice = $this->mine($studentId, $practiceId)->first(['id', 'skill_id', 'level', 'status']) ?? abort(404);

            $items = $this->attempts->items($practiceId);
            $about = DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->whereIn('q.id', $items->pluck('question_id'))->get(['q.id', 'q.skill_id', 't.title', 'q.complexity_level'])->keyBy('id');

            return ['id' => $practice->id, 'topic_id' => $practice->skill_id, 'level' => $practice->level, 'finished' => $practice->status !== 'IN_PROGRESS',
                'questions' => $this->attempts->questions($items, $studentId),
                'about' => array_values($items->map(fn (stdClass $i): array => ['question_id' => $i->question_id, 'topic_id' => $about[$i->question_id]->skill_id, 'topic' => $about[$i->question_id]->title, 'level' => $about[$i->question_id]->complexity_level])->all())];
        });
    }

    public function answer(string $studentId, string $practiceId, string $questionItemId, string $key, array $response): array
    {
        return $this->asServer(function () use ($studentId, $practiceId, $questionItemId, $key, $response): array {
            $practice = $this->mine($studentId, $practiceId)->lockForUpdate()->first(['id', 'status']) ?? abort(404);
            $item = $this->attempts->items($practiceId)->firstWhere('id', $questionItemId) ?? abort(404);
            $done = $this->attempts->respond($practice, $item, $studentId, $key, $response);
            // El tema y el nivel que tiene hoy: el docente pudo moverla
            $question = DB::table('submission_items as i')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')->join('questions as q', 'q.id', '=', 'v.question_id')
                ->where('i.id', $questionItemId)->sole(['q.id', 'q.skill_id', 'q.complexity_level']);

            return ['result' => $done['result'], 'finished' => DB::table('submissions')->where('id', $practiceId)->value('status') !== 'IN_PROGRESS',
                'counts' => $done['closed'] && ! $done['repeated'], 'try' => $done['try'], 'question_id' => $question->id, 'topic_id' => $question->skill_id, 'level' => $question->complexity_level];
        });
    }

    public function piece(string $studentId, string $practiceId, string $questionItemId, string $piece, string $target): ?array
    {
        return $this->asServer(function () use ($studentId, $practiceId, $questionItemId, $piece, $target): ?array {
            $practice = $this->mine($studentId, $practiceId)->lockForUpdate()->first(['id', 'status']) ?? abort(404);
            $item = $this->attempts->items($practiceId)->firstWhere('id', $questionItemId) ?? abort(404);

            return $this->attempts->piece($practice, $item, $piece, $target);
        });
    }

    public function answered(string $studentId, string $questionItemId): array
    {
        return $this->asServer(function () use ($studentId, $questionItemId): array {
            $practice = DB::table('submission_items')->where('id', $questionItemId)->where('user_id', $studentId)->whereNotNull('answered_at')->value('submission_id') ?? abort(404);

            return $this->attempts->questions($this->attempts->items($practice)->where('id', $questionItemId), $studentId)[0];
        });
    }

    public function history(string $studentId): array
    {
        return $this->asServer(fn (): array => array_values(DB::table('submissions as p')->leftJoin('skills as t', 't.id', '=', 'p.skill_id')->join('submission_items as i', 'i.submission_id', '=', 'p.id')
            ->where('p.user_id', $studentId)->whereIn('p.mode', ['PRACTICE', 'ERROR_DRILL'])->groupBy('p.id', 't.title')->havingRaw('count(i.answered_at) > 0')
            ->orderByDesc('p.started_at')->orderByDesc('p.id')->limit(self::HISTORY)
            ->selectRaw('p.id, p.skill_id, t.title, p.level, p.status, coalesce(p.finished_at, p.started_at) as at, count(*) as total, count(*) filter (where i.is_correct) as hits')->get()
            ->map(fn (stdClass $p): array => ['id' => $p->id, 'topic_id' => $p->skill_id, 'topic' => $p->title, 'level' => $p->level, 'finished' => $p->status !== 'IN_PROGRESS', 'at' => $p->at, 'right' => (int) $p->hits, 'total' => (int) $p->total])->all()));
    }

    /**
     * Un repaso después de cada dos del tema de hoy: se empieza y se sigue por lo que vino a practicar.
     *
     * @param  Collection<int, stdClass>  $now
     * @param  Collection<int, stdClass>  $before
     * @return Collection<int, stdClass>
     */
    private static function mixed(Collection $now, Collection $before): Collection
    {
        $all = [];
        foreach ($now->chunk(2)->values() as $n => $pair) {
            array_push($all, ...$pair, ...$before->slice($n, 1));
        }

        return collect([...$all, ...$before->slice((int) ceil($now->count() / 2))]);
    }

    /**
     * @param  array<string, string|int>  $scope
     * @param  Collection<int, stdClass>  $questions
     */
    private function create(string $studentId, array $scope, Collection $questions): string
    {
        if ($questions->isEmpty()) {
            Attempts::refuse('NOTHING_TO_PRACTICE', 'Aquí ya no hay preguntas para practicar.');
        }
        $id = (string) Str::uuid7();
        // Dos pestañas a la vez: gana una, y la otra sigue esa misma práctica
        $created = DB::table('submissions')->insertOrIgnore([...$scope, 'id' => $id, 'tenant_id' => $this->context->tenantId(), 'user_id' => $studentId]);
        if ($created === 1) {
            $this->attempts->add($id, $studentId, array_values($questions->all()));

            return $id;
        }

        return $this->unfinished($studentId, $scope) ?? abort(409);
    }

    /** @param array<string, string|int> $scope */
    private function unfinished(string $studentId, array $scope): ?string
    {
        return DB::table('submissions')->where($scope)->where('user_id', $studentId)->where('status', 'IN_PROGRESS')->value('id');
    }

    private function mine(string $studentId, string $practiceId): Builder
    {
        return DB::table('submissions')->where('id', $practiceId)->where('user_id', $studentId)->whereIn('mode', ['PRACTICE', 'ERROR_DRILL']);
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $work
     * @return T
     */
    private function asServer(Closure $work): mixed
    {
        return $this->context->elevate(fn () => DB::transaction($work));
    }
}
