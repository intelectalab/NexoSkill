<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\BankCopies;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** El banco de un curso, copiado en otro. Lo archivado se queda: ya no se usaba. */
final readonly class CopyBank implements BankCopies
{
    public function __construct(private Banks $banks) {}

    public function copy(string $fromCourse, string $toCourse): array
    {
        return DB::transaction(function () use ($fromCourse, $toCourse): array {
            $brought = DB::table('course_bank_questions')->where('course_id', $fromCourse)->get();
            $brought->isEmpty() || DB::table('course_bank_questions')->insert($brought->map(fn (stdClass $b): array => [...(array) $b, 'course_id' => $toCourse])->all());

            $bank = DB::table('question_banks')->where('course_id', $fromCourse)->first();
            if ($bank === null) {
                return ['questions' => [], 'topics' => []];
            }
            $bankId = (string) Str::uuid7();
            DB::table('question_banks')->insert([...(array) $bank, 'id' => $bankId, 'course_id' => $toCourse, 'created_at' => now(), 'updated_at' => now()]);

            $skills = DB::table('skills')->where('bank_id', $bank->id)->where('status', 'ACTIVE')->get();
            $topics = self::fresh($skills->pluck('id')->all());
            // De una vez: así una categoría y la que la contiene llegan juntas
            $skills->isEmpty() || DB::table('skills')->insert($skills->map(fn (stdClass $s): array => [...(array) $s, 'id' => $topics[$s->id], 'bank_id' => $bankId,
                'parent_id' => $s->parent_id === null ? null : ($topics[$s->parent_id] ?? null), 'import_id' => null])->all());
            foreach (DB::table('skill_prerequisites')->whereIn('skill_id', array_keys($topics))->whereIn('prerequisite_skill_id', array_keys($topics))->get() as $p) {
                DB::table('skill_prerequisites')->insert([...(array) $p, 'skill_id' => $topics[$p->skill_id], 'prerequisite_skill_id' => $topics[$p->prerequisite_skill_id]]);
            }

            return ['questions' => $this->questions($topics), 'topics' => $topics];
        });
    }

    public function bring(string $fromCourse, string $toCourse, array $questionIds, array $topicIds): array
    {
        return DB::transaction(function () use ($fromCourse, $toCourse, $questionIds, $topicIds): array {
            $rows = DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
                ->where('b.course_id', $fromCourse)
                // Un borrador solo viaja si lo pidieron: lo que se escribió para una partida se juega así
                ->where(fn (Builder $w) => $w->where(fn (Builder $o) => $o->whereIn('q.id', $questionIds)->whereIn('q.status', ['PUBLISHED', 'DRAFT']))->orWhere(fn (Builder $o) => $o->whereIn('q.skill_id', $topicIds)->where('q.status', 'PUBLISHED')))->get('q.*');
            if ($rows->isEmpty()) {
                return ['questions' => [], 'topics' => []];
            }
            $bankId = $this->banks->idFor($toCourse);
            // Dos a la vez no crean el mismo tema dos veces
            DB::table('question_banks')->where('id', $bankId)->lockForUpdate()->value('id');
            $topics = [];
            foreach (DB::table('skills')->whereIn('id', $rows->pluck('skill_id')->unique()->all())->orderBy('order_index')->get() as $s) {
                $topics[$s->id] = $this->banks->place($bankId, $this->banks->pathOf($s->id));
                DB::table('skills')->where('id', $topics[$s->id])->where('concept_text', '')->update(['concept_text' => $s->concept_text]);
            }
            $same = $this->same($rows->pluck('id')->all(), array_values($topics));

            return ['questions' => [...$same, ...$this->write($rows->reject(fn (stdClass $q): bool => isset($same[$q->id])), $topics)], 'topics' => $topics];
        });
    }

    /**
     * Las que ya están, publicadas y con la misma respuesta.
     *
     * @param  array<array-key, mixed>  $ids
     * @param  list<string>  $topics
     * @return array<string, string>
     */
    private function same(array $ids, array $topics): array
    {
        return DB::table('questions as q')->join('question_versions as v', 'v.id', '=', 'q.current_version_id')->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')
            ->join('question_versions as w', fn (JoinClause $j) => $j->on('w.kind', '=', 'v.kind')->on('w.prompt_json', '=', 'v.prompt_json'))
            ->join('question_version_secrets as x', fn (JoinClause $j) => $j->on('x.question_version_id', '=', 'w.id')->on('x.answer_key_json', '=', 's.answer_key_json'))
            ->join('questions as p', 'p.current_version_id', '=', 'w.id')
            ->whereIn('q.id', $ids)->whereIn('p.skill_id', $topics)->where('p.status', 'PUBLISHED')->select(['q.id as mine', 'p.id as there'])->pluck('there', 'mine')->all();
    }

    /**
     * De cada una, la versión publicada; de un borrador, la última.
     *
     * @param  array<string, string>  $topics
     * @return array<string, string>
     */
    private function questions(array $topics): array
    {
        return $this->write(DB::table('questions')->whereIn('skill_id', array_keys($topics))->where('status', '<>', 'ARCHIVED')->get(), $topics);
    }

    /**
     * @param  Collection<int, stdClass>  $rows
     * @param  array<string, string>  $topics
     * @return array<string, string>
     */
    private function write(Collection $rows, array $topics): array
    {
        $ids = self::fresh($rows->pluck('id')->all());
        foreach ($rows->chunk(200) as $chunk) {
            $versions = DB::table('question_versions')->whereIn('question_id', $chunk->pluck('id'))->orderBy('version_number')->get()->groupBy('question_id');
            $questions = $copies = $from = [];
            foreach ($chunk as $q) {
                /** @var stdClass|null $version */
                $version = $versions->get($q->id)?->firstWhere('id', $q->current_version_id) ?? $versions->get($q->id)?->last();
                $versionId = (string) Str::uuid7();
                $questions[] = [...(array) $q, 'import_id' => null, 'id' => $ids[$q->id], 'skill_id' => $topics[$q->skill_id], 'origin' => 'COPY', 'created_at' => now(),
                    'current_version_id' => $q->current_version_id === null ? null : $versionId];
                if ($version !== null) {
                    $copies[] = [...(array) $version, 'id' => $versionId, 'question_id' => $ids[$q->id], 'version_number' => 1, 'is_frozen' => false, 'created_at' => now()];
                    $from[$version->id] = $versionId;
                }
            }
            DB::table('questions')->insert($questions);
            DB::table('question_versions')->insert($copies);
            DB::table('question_version_secrets')->insert(DB::table('question_version_secrets')->whereIn('question_version_id', array_keys($from))->get()
                ->map(fn (stdClass $s): array => [...(array) $s, 'question_version_id' => $from[$s->question_version_id]])->all());
        }

        return $ids;
    }

    /**
     * @param  array<array-key, mixed>  $ids
     * @return array<string, string>
     */
    private static function fresh(array $ids): array
    {
        $new = [];
        foreach ($ids as $id) {
            is_string($id) && $new[$id] = (string) Str::uuid7();
        }

        return $new;
    }
}
