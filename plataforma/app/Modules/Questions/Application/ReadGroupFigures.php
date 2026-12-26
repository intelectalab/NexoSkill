<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Application\Contracts\GroupFigures;
use App\Modules\Questions\Domain\Variants;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

final readonly class ReadGroupFigures implements GroupFigures
{
    public function __construct(private TenantContext $context, private Judge $judge) {}

    public function of(string $courseId, ?array $studentIds = null): array
    {
        return $this->context->elevate(function () use ($courseId, $studentIds): array {
            $all = $this->answered($courseId, $studentIds)->selectRaw('count(distinct i.user_id) as people, count(*) as answers, round(100 * avg(greatest(i.score_fraction, 0))) as percent')->first();
            $people = (int) ($all->people ?? 0);
            // Un tema también necesita cinco personas: si no, sería la cifra de una sola
            $hardest = $people < self::LEAST ? null : $this->answered($courseId, $studentIds)->whereNotNull('i.score_fraction')->groupBy('t.id', 't.title')->havingRaw('count(distinct i.user_id) >= ?', [self::LEAST])
                ->orderByRaw('avg(greatest(i.score_fraction, 0))')->orderBy('t.title')->selectRaw('t.title as topic, round(100 * avg(greatest(i.score_fraction, 0))) as percent')->first();

            return ['people' => $people, 'answers' => (int) ($all->answers ?? 0), 'percent' => $people < self::LEAST || $all?->percent === null ? null : (int) $all->percent,
                'hardest' => $hardest === null ? null : ['topic' => $hardest->topic, 'percent' => (int) $hardest->percent]];
        });
    }

    public function samples(string $courseId, int $count): array
    {
        return $this->context->elevate(function () use ($courseId, $count): array {
            $shown = [];
            // Una de cada tipo primero, para que se vea la variedad
            $rows = DB::query()->fromSub($this->answered($courseId, null)->groupBy('v.id', 'v.kind')->selectRaw('v.id, v.kind, count(*) as times, row_number() over (partition by v.kind order by count(*) desc, v.id) as place'), 'x')
                ->orderBy('x.place')->orderByDesc('x.times')->orderBy('x.id')->limit(40)->pluck('x.id');
            foreach ($rows as $id) {
                $row = DB::table('question_versions as v')->join('question_version_secrets as s', 's.question_version_id', '=', 'v.id')->where('v.id', $id)->first(['v.kind', 'v.prompt_json', 's.answer_key_json']);
                if ($row === null || preg_match('/"(image|audio|figures|video)"\s*:\s*[{\[]/', $row->prompt_json) === 1) {
                    continue;
                }
                $seed = crc32((string) $id) % 2000000000 + 1;
                $version = Variants::pick(['kind' => $row->kind, 'prompt' => json_decode($row->prompt_json, true, flags: JSON_THROW_ON_ERROR), 'secret' => json_decode($row->answer_key_json, true, flags: JSON_THROW_ON_ERROR),
                    'feedback' => [], 'hint' => '', 'explanation' => ''], $seed);
                if (Judge::isGame($version)) {
                    continue;
                }
                $shown[] = ['kind' => $row->kind, 'prompt' => $this->judge->present($version, $seed)];
                if (count($shown) === $count) {
                    break;
                }
            }

            return $shown;
        });
    }

    /**
     * Lo respondido en el curso: en sus actividades, sus cuestionarios, sus simulacros y la práctica de sus temas.
     *
     * @param  list<string>|null  $studentIds
     */
    private function answered(string $courseId, ?array $studentIds): Builder
    {
        return DB::table('submission_items as i')->join('submissions as s', 's.id', '=', 'i.submission_id')->join('question_versions as v', 'v.id', '=', 'i.question_version_id')
            ->join('questions as q', 'q.id', '=', 'v.question_id')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
            ->whereNotNull('i.answered_at')->where('s.status', '<>', 'VOIDED')
            ->where(fn (Builder $w) => $w->where('s.course_id', $courseId)->orWhere('b.course_id', $courseId)
                ->orWhereIn('s.mock_exam_id', DB::table('mock_exams')->where('course_id', $courseId)->select('id')))
            ->when($studentIds !== null, fn (Builder $q) => $q->whereIn('i.user_id', $studentIds ?? []));
    }
}
