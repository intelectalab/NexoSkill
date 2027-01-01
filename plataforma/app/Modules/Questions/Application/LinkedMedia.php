<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Shared\Text\Marks;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Los audios, videos y sitios de fuera que usan las preguntas: no se guardan aquí, así que ni se copian ni se sabe si siguen. */
final readonly class LinkedMedia
{
    public function __construct(private Banks $banks) {}

    /** Cuántos distintos usa el banco de un curso. Se detiene si esta persona no puede entrar a él. */
    public function inCourse(string $courseId): int
    {
        $bank = DB::table('question_banks')->where('course_id', $courseId)->value('id');
        if ($bank === null) {
            return 0;
        }
        $this->banks->authorize($bank);

        return count(array_unique(array_merge(...array_values($this->rows()->where('b.course_id', $courseId)->get()->map(self::of(...))->all()))));
    }

    /**
     * Todos los de la institución, con las preguntas que los usan.
     *
     * @return array<string, list<array{question: string, author: string|null, course: string|null, stem: string}>> por su dirección
     */
    public function all(): array
    {
        $out = [];
        foreach ($this->rows()->orderBy('q.id')->cursor() as $row) {
            foreach (self::of($row) as $url) {
                $out[$url][] = ['question' => $row->id, 'author' => $row->created_by, 'course' => $row->course_id, 'stem' => (string) $row->stem];
            }
        }

        return $out;
    }

    /** La versión que reciben hoy los alumnos; de una que nunca se publicó, la última. */
    private function rows(): Builder
    {
        return DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
            ->join('question_versions as v', fn ($j) => $j->on('v.question_id', '=', 'q.id')->whereRaw('v.id = coalesce(q.current_version_id, (select x.id from question_versions x where x.question_id = q.id order by x.version_number desc limit 1))'))
            ->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')->where('q.status', '<>', 'ARCHIVED')
            ->whereRaw("(s.explanation_text like '%:https://%' or s.distractor_feedback_json::text like '%:https:%' or s.hints_json::text like '%:https:%' or v.prompt_json::text like '%\"url\"%' or s.answer_key_json::text like '%\"url\"%')")
            ->select(['q.id', 'q.created_by', 'b.course_id', DB::raw("v.prompt_json->>'stem' as stem"), 'v.prompt_json', 's.answer_key_json', 's.explanation_text', 's.distractor_feedback_json', 's.hints_json']);
    }

    /** @return list<string> */
    private static function of(stdClass $row): array
    {
        $out = Marks::links((string) $row->explanation_text);
        $walk = function (mixed $value, int|string $key) use (&$out): void {
            if (! is_string($value)) {
                return;
            }
            // Una pista guarda la dirección aparte, en «url»
            array_push($out, ...($key === 'url' && str_starts_with($value, 'https://') ? [$value] : Marks::links($value)));
        };
        foreach ([$row->prompt_json, $row->answer_key_json, $row->distractor_feedback_json, $row->hints_json] as $json) {
            $data = $json === null ? null : json_decode($json, true);
            is_array($data) && array_walk_recursive($data, $walk);
        }

        return array_values(array_unique($out));
    }
}
