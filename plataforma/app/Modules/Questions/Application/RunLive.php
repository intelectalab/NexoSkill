<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Questions\Application\Contracts\LiveBank;
use App\Modules\Questions\Domain\Variants;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/** @phpstan-import-type Version from Judge */
final readonly class RunLive implements LiveBank
{
    /** Los que se responden tocando, sin escribir ni arrastrar. */
    private const array KINDS = ['single', 'multi', 'tf'];

    private const int MAX = 30;

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private Judge $judge, private QuestionImages $images, private Banks $banks) {}

    public function sources(string $courseId): array
    {
        $quizzes = [];
        foreach ($this->quizzes($courseId) as $id => $quiz) {
            $picks = $quiz['content']['picks'] ?? [];
            $usable = count($this->fixed($quiz['content']));
            foreach ($picks as $pick) {
                $usable += min($pick['count'], $this->ofPick($courseId, $pick)->count());
            }
            if ($usable > 0) {
                $quizzes[] = ['id' => $id, 'title' => $quiz['title'], 'questions' => min(self::MAX, $usable), 'all' => count($quiz['content']['questions'] ?? []) + array_sum(array_column($picks, 'count'))];
            }
        }

        $own = $this->open($courseId)->groupBy('q.skill_id')->selectRaw('q.skill_id, count(*) as n')->pluck('n', 'skill_id');
        $topics = [];
        foreach (DB::table('question_banks')->where(fn (Builder $w) => $w->whereNull('course_id')->orWhere('course_id', $courseId))->orderByRaw('course_id is null')->pluck('id') as $bank) {
            $tree = $this->banks->tree($bank);
            // Una madre cuenta también lo que tienen las suyas
            $sums = [];
            foreach (array_reverse($tree) as $t) {
                $sums[$t['id']] = ($sums[$t['id']] ?? 0) + (int) ($own[$t['id']] ?? 0);
                if ($t['parent'] !== null) {
                    $sums[$t['parent']] = ($sums[$t['parent']] ?? 0) + $sums[$t['id']];
                }
            }
            foreach ($tree as $t) {
                if ($sums[$t['id']] > 0) {
                    $topics[] = ['id' => $t['id'], 'path' => $t['path'], 'questions' => $sums[$t['id']]];
                }
            }
        }

        return ['quizzes' => $quizzes, 'topics' => $topics];
    }

    public function deal(string $courseId, ?string $quizId, ?string $topicId, int $count): array
    {
        if ($quizId !== null) {
            $quiz = $this->quizzes($courseId)[$quizId] ?? abort(404);
            $versions = $this->fixed($quiz['content']);
            foreach ($quiz['content']['picks'] ?? [] as $pick) {
                /** @var list<string> $more */
                $more = $this->ofPick($courseId, $pick)->whereNotIn('v.id', $versions)->inRandomOrder()->limit($pick['count'])->pluck('v.id')->all();
                $versions = [...$versions, ...$more];
            }
            $title = $quiz['title'];
            $versions = array_slice($versions, 0, self::MAX);
        } else {
            $topic = DB::table('skills as t')->join('question_banks as b', 'b.id', '=', 't.bank_id')->where('t.id', $topicId)->where('t.status', 'ACTIVE')
                ->where(fn (Builder $w) => $w->whereNull('b.course_id')->orWhere('b.course_id', $courseId))->first(['t.id', 't.title']) ?? abort(404);
            $title = $topic->title;
            /** @var list<string> $versions */
            $versions = $this->open($courseId)->whereIn('q.skill_id', $this->banks->branch([$topic->id]))->inRandomOrder()->limit(min($count, self::MAX))->pluck('v.id')->all();
        }

        return ['title' => $title, 'questions' => array_map(fn (string $id): array => ['version_id' => $id, 'seed' => random_int(1, PHP_INT_MAX)], $versions)];
    }

    public function show(string $versionId, int $seed, string $personId): array
    {
        $version = $this->version($versionId, $seed);

        return ['kind' => $version['kind'], 'prompt' => $this->images->linked($this->judge->present($version, $seed), $personId)];
    }

    public function check(string $versionId, int $seed, array $response): array
    {
        $checked = $this->judge->check($this->version($versionId, $seed), $response, PHP_INT_MAX);

        return ['response' => $checked['response'], 'fraction' => (float) $checked['fraction']];
    }

    public function solve(string $versionId, int $seed, ?array $response): array
    {
        $version = $this->version($versionId, $seed);

        return $response === null ? $this->judge->blank($version) : $this->judge->last($version, $response)['result'];
    }

    /** @return Version con los números de esta partida. La lee el servidor: el alumno no llega al banco */
    private function version(string $versionId, int $seed): array
    {
        $row = $this->context->elevate(fn (): stdClass => DB::table('question_versions as v')->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')->where('v.id', $versionId)
            ->sole(['v.kind', 'v.prompt_json', 's.answer_key_json', 's.distractor_feedback_json', 's.hints_json', 's.explanation_text']));

        return Variants::pick(QuestionStore::decode($row), $seed);
    }

    /** @return array<string, array{title: string, content: array<string, mixed>}> los cuestionarios del curso, como los ven sus alumnos */
    private function quizzes(string $courseId): array
    {
        $found = [];
        foreach (array_merge([], ...array_column($this->courses->lastPublished($courseId)['sections'] ?? [], 'items')) as $item) {
            if ($item['type'] === 'QUIZ') {
                $found[$item['id']] = ['title' => $item['title'], 'content' => $item['content']];
            }
        }

        return $found;
    }

    /**
     * Las que van siempre en ese cuestionario.
     *
     * @param  array<string, mixed>  $content
     * @return list<string> en su orden
     */
    private function fixed(array $content): array
    {
        $ids = array_column($content['questions'] ?? [], 'id');
        /** @var array<string, string> $versions */
        $versions = $this->playable()->whereIn('q.id', $ids)->pluck('v.id as version_id', 'q.id')->all();

        /** @var list<string> */
        return array_values(array_filter(array_map(fn (string $id): ?string => $versions[$id] ?? null, $ids)));
    }

    /** @param array<string, mixed> $pick «20 de Matemática» */
    private function ofPick(string $courseId, array $pick): Builder
    {
        return $this->ofCourse($courseId)->whereIn('q.skill_id', ($pick['subs'] ?? true) ? $this->banks->branch([$pick['topic']]) : [$pick['topic']])
            ->when($pick['level'] !== null, fn (Builder $q) => $q->where('q.complexity_level', $pick['level']));
    }

    /** Sin las de los cuestionarios ni las reservadas: jugando se ve la respuesta. */
    private function open(string $courseId): Builder
    {
        return $this->ofCourse($courseId)->where('q.exam_only', false)->whereNotIn('q.id', $this->courses->quizQuestions());
    }

    private function ofCourse(string $courseId): Builder
    {
        return $this->playable()->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')->where('t.status', 'ACTIVE')
            ->where(fn (Builder $w) => $w->whereNull('b.course_id')->orWhere('b.course_id', $courseId));
    }

    private function playable(): Builder
    {
        return DB::table('questions as q')->join('question_versions as v', 'v.id', '=', 'q.current_version_id')->where('q.status', 'PUBLISHED')->whereIn('v.kind', self::KINDS);
    }
}
