<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Las preguntas al azar de un examen: «20 de Matemática». Una categoría trae también las que tiene dentro, repartidas
 * entre ellas, salvo que se pida sin subcategorías. Puede pedirse un nivel; sin él, entran también las que no tienen.
 * Un juego dice al momento si acertó: solo sale donde se corrige pregunta por pregunta («games»).
 *
 * @phpstan-type Pick array{topic: string, subs?: bool, level: int|null, count: int, points: float|int|string}
 */
final readonly class ExamPool
{
    public function __construct(private Banks $banks) {}

    /**
     * Las categorías con algo que preguntar, dentro o en las suyas, en el orden del banco. El nivel 0: las que no tienen.
     *
     * @return list<array{id: string, parent: string|null, unit: string, title: string, path: string, depth: int, course: bool, counts: array<int, int>}>
     */
    public function topics(string $courseId, bool $games = false): array
    {
        $counts = $this->query($courseId, $games)->groupBy('t.id', 'q.complexity_level')->selectRaw('t.id, q.complexity_level as level, count(*) as n')->get()->groupBy('id');
        $own = fn (string $id): array => $counts->get($id)?->mapWithKeys(fn (stdClass $c): array => [(int) $c->level => (int) $c->n])->all() ?? [];
        $out = [];
        foreach (DB::table('question_banks')->where(fn (Builder $w) => $w->whereNull('course_id')->orWhere('course_id', $courseId))->orderByRaw('course_id is null')->get(['id', 'course_id']) as $bank) {
            $tree = $this->banks->tree($bank->id);
            // De abajo hacia arriba: una madre sin preguntas propias sirve si las hay en las suyas
            $useful = [];
            foreach (array_reverse($tree) as $t) {
                if ($own($t['id']) !== [] || isset($useful[$t['id']])) {
                    $useful[$t['id']] = true;
                    $t['parent'] === null || $useful[$t['parent']] = true;
                }
            }
            foreach ($tree as $t) {
                if (isset($useful[$t['id']])) {
                    $out[] = ['id' => $t['id'], 'parent' => $t['parent'], 'unit' => $t['unit'], 'title' => $t['title'], 'path' => $t['path'], 'depth' => $t['depth'], 'course' => $bank->course_id !== null, 'counts' => $own($t['id'])];
                }
            }
        }

        return $out;
    }

    /**
     * Lo que falta para poder armar el examen, o null si alcanza.
     *
     * @param  list<Pick>  $picks
     * @param  list<string>  $fixed  las que van siempre: no salen otra vez al azar
     */
    public function shortage(string $courseId, array $picks, array $fixed, bool $games = false): ?string
    {
        foreach ($this->hand($courseId, $picks, $fixed, $games) as $k => $got) {
            if (count($got) < $picks[$k]['count']) {
                $title = DB::table('skills')->where('id', $picks[$k]['topic'])->value('title') ?? 'Una categoría';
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
    public function hand(string $courseId, array $picks, array $fixed, bool $games = false): array
    {
        if ($picks === []) {
            return [];
        }
        $from = array_map(fn (array $p): array => ($p['subs'] ?? true) ? $this->banks->branch([$p['topic']]) : [$p['topic']], $picks);
        $rows = $this->query($courseId, $games)->whereIn('t.id', array_values(array_unique(array_merge(...$from))))->whereNotIn('q.id', $fixed)
            ->get(['q.id', 'v.id as version_id', 't.id as topic', 'q.complexity_level as level'])->shuffle();
        // Repartidas: la primera de cada categoría, después la segunda de cada una…
        $turn = [];
        $rows = $rows->map(function (stdClass $q) use (&$turn): stdClass {
            $q->turn = $turn[$q->topic] = ($turn[$q->topic] ?? 0) + 1;

            return $q;
        })->sortBy('turn')->values();
        $fits = fn (stdClass $q, int $k): bool => in_array($q->topic, $from[$k], true) && ($picks[$k]['level'] === null || $q->level === $picks[$k]['level']);
        $order = array_keys($picks);
        // Primero elige quien menos tiene de dónde: así otro pedido más amplio no se las lleva
        usort($order, fn (int $a, int $b): int => $rows->filter(fn (stdClass $q): bool => $fits($q, $a))->count() <=> $rows->filter(fn (stdClass $q): bool => $fits($q, $b))->count());
        $hands = array_fill(0, count($picks), []);
        foreach ($order as $k) {
            $pick = $picks[$k];
            $mine = $rows->filter(fn (stdClass $q): bool => $fits($q, $k))->take($pick['count']);
            $rows = $rows->diffKeys($mine);
            $hands[$k] = array_values($mine->map(function (stdClass $q) use ($pick): stdClass {
                $q->max_points = $pick['points'];

                return $q;
            })->all());
        }

        return $hands;
    }

    private function query(string $courseId, bool $games): Builder
    {
        return DB::table('questions as q')->join('skills as t', 't.id', '=', 'q.skill_id')->join('question_banks as b', 'b.id', '=', 't.bank_id')
            ->join('question_versions as v', 'v.id', '=', 'q.current_version_id')
            ->where('q.status', 'PUBLISHED')->where('t.status', 'ACTIVE')->whereIn('v.kind', $games ? KindCatalog::codes() : KindCatalog::examinable())
            ->where(fn (Builder $w) => $w->whereNull('b.course_id')->orWhere('b.course_id', $courseId));
    }
}
