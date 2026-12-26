<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Las preguntas al azar de un examen: «5 de Cinemática, nivel 2». Cada tema puede pedirse por nivel y también en
 * cualquier nivel; primero se reparten las que piden uno, para que las otras no se las lleven.
 *
 * @phpstan-type Pick array{topic: string, level: int|null, count: int, points: float|int|string}
 */
final readonly class ExamPool
{
    /** @return list<array{id: string, unit: string, title: string, course: bool, counts: array<int, int>}> los temas con algo que preguntar */
    public function topics(string $courseId): array
    {
        $counts = $this->query($courseId)->groupBy('t.id', 'q.complexity_level')->selectRaw('t.id, q.complexity_level as level, count(*) as n')->get()->groupBy('id');

        return array_values(DB::table('skills as t')->join('question_banks as b', 'b.id', '=', 't.bank_id')->whereIn('t.id', $counts->keys()->all())
            ->orderByRaw('b.course_id is null')->orderBy('t.unit_title')->orderBy('t.order_index')->orderBy('t.title')->get(['t.id', 't.unit_title', 't.title', 'b.course_id'])
            ->map(fn (stdClass $t): array => ['id' => $t->id, 'unit' => $t->unit_title, 'title' => $t->title, 'course' => $t->course_id !== null,
                'counts' => $counts->get($t->id)?->pluck('n', 'level')->map(fn (mixed $n): int => (int) $n)->all() ?? []])->all());
    }

    /**
     * Lo que falta para poder armar el examen, o null si alcanza.
     *
     * @param  list<Pick>  $picks
     * @param  list<string>  $fixed  las que van siempre: no salen otra vez al azar
     */
    public function shortage(string $courseId, array $picks, array $fixed): ?string
    {
        foreach ($this->hand($courseId, $picks, $fixed) as $k => $got) {
            if (count($got) < $picks[$k]['count']) {
                $title = DB::table('skills')->where('id', $picks[$k]['topic'])->value('title') ?? 'Un tema';
                $level = $picks[$k]['level'] === null ? '' : ", nivel {$picks[$k]['level']}";

                return "de «{$title}»{$level} pides {$picks[$k]['count']} al azar y quedan ".count($got).'.';
            }
        }

        return null;
    }

    /**
     * @param  list<Pick>  $picks
     * @param  list<string>  $fixed
     * @return list<list<stdClass>> las que tocaron en cada pedido
     */
    public function hand(string $courseId, array $picks, array $fixed): array
    {
        if ($picks === []) {
            return [];
        }
        $rows = $this->query($courseId)->whereIn('t.id', array_column($picks, 'topic'))->whereNotIn('q.id', $fixed)
            ->get(['q.id', 'v.id as version_id', 't.id as topic', 'q.complexity_level as level'])->shuffle();
        $order = array_keys($picks);
        usort($order, fn (int $a, int $b): int => ($picks[$a]['level'] === null) <=> ($picks[$b]['level'] === null));
        $hands = array_fill(0, count($picks), []);
        foreach ($order as $k) {
            $pick = $picks[$k];
            $mine = $rows->filter(fn (stdClass $q): bool => $q->topic === $pick['topic'] && ($pick['level'] === null || $q->level === $pick['level']))->take($pick['count']);
            $rows = $rows->diffKeys($mine);
            $hands[$k] = array_values($mine->map(function (stdClass $q) use ($pick): stdClass {
                $q->max_points = $pick['points'];

                return $q;
            })->all());
        }

        return $hands;
    }

    private function query(string $courseId): Builder
    {
        return DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
            ->join('question_versions as v', 'v.id', '=', 'q.current_version_id')
            ->where('q.status', 'PUBLISHED')->where('t.status', 'ACTIVE')->whereIn('v.kind', KindCatalog::examinable())
            ->where(fn (Builder $w) => $w->whereNull('b.course_id')->orWhere('b.course_id', $courseId));
    }
}
