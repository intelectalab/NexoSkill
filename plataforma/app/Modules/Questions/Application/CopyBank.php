<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\BankCopies;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** El banco de un curso, copiado en otro. Lo archivado se queda: ya no se usaba. */
final readonly class CopyBank implements BankCopies
{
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
            foreach ($skills as $s) {
                DB::table('skills')->insert([...(array) $s, 'id' => $topics[$s->id], 'bank_id' => $bankId]);
            }
            foreach (DB::table('skill_prerequisites')->whereIn('skill_id', array_keys($topics))->whereIn('prerequisite_skill_id', array_keys($topics))->get() as $p) {
                DB::table('skill_prerequisites')->insert([...(array) $p, 'skill_id' => $topics[$p->skill_id], 'prerequisite_skill_id' => $topics[$p->prerequisite_skill_id]]);
            }

            return ['questions' => $this->questions($topics), 'topics' => $topics];
        });
    }

    /**
     * De cada una, la versión publicada; de un borrador, la última.
     *
     * @param  array<string, string>  $topics
     * @return array<string, string>
     */
    private function questions(array $topics): array
    {
        $rows = DB::table('questions')->whereIn('skill_id', array_keys($topics))->where('status', '<>', 'ARCHIVED')->get();
        $ids = self::fresh($rows->pluck('id')->all());
        foreach ($rows->chunk(200) as $chunk) {
            $versions = DB::table('question_versions')->whereIn('question_id', $chunk->pluck('id'))->orderBy('version_number')->get()->groupBy('question_id');
            $questions = $copies = $from = [];
            foreach ($chunk as $q) {
                /** @var stdClass|null $version */
                $version = $versions->get($q->id)?->firstWhere('id', $q->current_version_id) ?? $versions->get($q->id)?->last();
                $versionId = (string) Str::uuid7();
                $questions[] = [...(array) $q, 'id' => $ids[$q->id], 'skill_id' => $topics[$q->skill_id], 'origin' => 'COPY', 'created_at' => now(),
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
