<?php

declare(strict_types=1);

namespace App\Modules\LiveGames\Application;

use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Questions\Application\Contracts\LiveBank;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Lo que muestra cada pantalla de una partida. Mientras una pregunta está abierta no sale nada que deje ver la respuesta:
 * ni la solución, ni si alguien acertó, ni los puntos de esa pregunta.
 *
 * @phpstan-type Row array{id: string, points: int, place: int}
 */
final readonly class GameView
{
    private const int TOP = 5;

    /** Entre niños solo se nombra a los tres primeros, y a nadie se le dice en qué puesto quedó. */
    private const int TOP_OF_CHILDREN = 3;

    public function __construct(private TenantContext $context, private CurrentPerson $person, private StudentDirectory $people, private LiveBank $bank, private LiveChannel $channel, private Games $games) {}

    /** @return array<string, mixed> lo que ve un alumno en su teléfono */
    public function player(stdClass $game): array
    {
        return $this->context->elevate(function () use ($game): array {
            [$common, $question, $phase, $rows, $children] = $this->common($game);
            $me = $this->person->id();
            $mine = $rows[$me] ?? null;
            $answer = $question === null ? null : DB::table('live_game_answers')->where('question_id', $question->id)->where('user_id', $me)->first(['response_json', 'points']);
            $response = $answer === null ? null : json_decode($answer->response_json, true, flags: JSON_THROW_ON_ERROR);

            return [
                ...$common,
                'top' => $phase === 'RESULT' || $phase === 'FINISHED' ? $this->top($rows, $children, $me) : [],
                'me' => $mine === null ? null : ['points' => $mine['points'], 'place' => $children || $mine['points'] === 0 ? null : $mine['place'], 'answered' => $answer !== null, 'response' => $response],
                'result' => $phase === 'RESULT' && $question !== null && $mine !== null
                    ? ['won' => (int) ($answer->points ?? 0), ...$this->bank->solve($question->question_version_id, (int) $question->seed, $response)] : null,
            ];
        });
    }

    /** @return array<string, mixed> lo que ven el docente y el proyector */
    public function host(stdClass $game): array
    {
        return $this->context->elevate(function () use ($game): array {
            [$common, $question, $phase, $rows, $children] = $this->common($game);
            $over = $phase === 'RESULT' || $phase === 'FINISHED';
            // Los que acaban de entrar, primero. En la pantalla no caben cien nombres
            $names = $phase === 'LOBBY' ? array_values($this->names(DB::table('live_game_players')->where('game_id', $game->id)->orderByDesc('joined_at')->limit(60)->pluck('user_id')->all())) : [];

            return [
                ...$common,
                'code' => $game->code,
                'names' => $names,
                'answered' => $question === null ? 0 : DB::table('live_game_answers')->where('question_id', $question->id)->count(),
                'top' => $over ? $this->top($rows, $children, null) : [],
                'solution' => $phase === 'RESULT' && $question !== null ? $this->bank->solve($question->question_version_id, (int) $question->seed, null) : null,
                'counts' => $phase === 'RESULT' && $question !== null ? (object) $this->counts($question->id) : null,
            ];
        });
    }

    /** @return array{array<string, mixed>, stdClass|null, string, array<string, Row>, bool} */
    private function common(stdClass $game): array
    {
        $now = Games::now();
        $phase = match (true) {
            $game->status !== 'PLAYING' => $game->status,
            Games::isOpen($game) => 'QUESTION',
            default => 'RESULT',
        };
        $questions = DB::table('live_game_questions')->where('game_id', $game->id)->orderBy('position')->get(['id', 'position', 'question_version_id', 'seed']);
        $question = $phase === 'QUESTION' || $phase === 'RESULT' ? $questions->firstWhere('position', $game->position) : null;
        $level = $this->games->levelOf($game->course_id);
        // Los puntos de la que está abierta no cuentan todavía: verlos subir diría que acertó
        $rows = $this->ranking($game->id, $phase === 'QUESTION' ? $game->position - 1 : $game->position);

        return [[
            'id' => $game->id, 'course_id' => $game->course_id, 'title' => $game->title, 'style' => $game->style, 'level' => $level, 'phase' => $phase, 'version' => $game->version,
            'position' => $game->position, 'total' => $questions->count(), 'players' => count($rows), 'seconds' => $game->seconds,
            'now' => $now, 'opens' => $phase === 'QUESTION' ? $game->opens_ms : null, 'closes' => $phase === 'QUESTION' ? $game->closes_ms : null,
            'question' => $question === null ? null : ['id' => $question->id, ...$this->bank->show($question->question_version_id, (int) $question->seed, $this->person->id())],
            'live' => $phase === 'FINISHED' ? null : $this->channel->address($game->id),
        ], $question, $phase, $rows, in_array($level, ['KINDER', 'PRIMARY'], true)];
    }

    /** @return array<string, Row> por persona, del primero al último. Con los mismos puntos va antes quien respondió más rápido */
    private function ranking(string $gameId, int $upTo): array
    {
        $rows = DB::select('select p.user_id, coalesce(sum(a.points), 0) as points from live_game_players p
            left join (live_game_answers a join live_game_questions q on q.tenant_id = a.tenant_id and q.id = a.question_id and q.position <= ?) on a.tenant_id = p.tenant_id and a.game_id = p.game_id and a.user_id = p.user_id
            where p.game_id = ? group by p.user_id, p.joined_at order by points desc, coalesce(sum(a.spent_ms) filter (where a.fraction > 0), 0), p.joined_at, p.user_id', [$upTo, $gameId]);
        $ranking = [];
        foreach ($rows as $i => $row) {
            $ranking[(string) $row->user_id] = ['id' => (string) $row->user_id, 'points' => (int) $row->points, 'place' => $i + 1];
        }

        return $ranking;
    }

    /**
     * @param  array<string, Row>  $rows
     * @return list<array{place: int, name: string, points: int, me: bool}>
     */
    public function top(array $rows, bool $children, ?string $me): array
    {
        $first = array_slice(array_filter($rows, fn (array $r): bool => $r['points'] > 0), 0, $children ? self::TOP_OF_CHILDREN : self::TOP);
        $names = $this->names(array_column($first, 'id'));

        return array_values(array_map(fn (array $r): array => ['place' => $r['place'], 'name' => $names[$r['id']] ?? '', 'points' => $r['points'], 'me' => $r['id'] === $me], $first));
    }

    /**
     * El nombre y la inicial del apellido: es lo que se proyecta.
     *
     * @param  array<array-key, mixed>  $ids
     * @return array<string, string>
     */
    private function names(array $ids): array
    {
        /** @var list<string> $ids */
        $ids = array_values($ids);
        $known = $ids === [] ? [] : $this->people->describe($ids);
        $names = [];
        foreach ($ids as $id) {
            if (isset($known[$id])) {
                $initial = mb_substr($known[$id]['last_name'], 0, 1);
                $names[$id] = trim($known[$id]['first_name'].($initial === '' ? '' : " $initial."));
            }
        }

        return $names;
    }

    /** @return array<string, int> cuántos eligieron cada opción; en verdadero o falso, «id:1» y «id:0» */
    private function counts(string $questionId): array
    {
        $counts = [];
        foreach (DB::table('live_game_answers')->where('question_id', $questionId)->pluck('response_json') as $json) {
            /** @var array{selected?: string|list<string>, values?: array<string, bool>} $response */
            $response = json_decode($json, true, flags: JSON_THROW_ON_ERROR);
            $chosen = (array) ($response['selected'] ?? []);
            foreach ($response['values'] ?? [] as $id => $value) {
                $chosen[] = $id.':'.(int) $value;
            }
            foreach ($chosen as $id) {
                $counts[$id] = ($counts[$id] ?? 0) + 1;
            }
        }

        return $counts;
    }
}
