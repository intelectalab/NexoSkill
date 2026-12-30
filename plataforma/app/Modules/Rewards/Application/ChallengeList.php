<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Application;

use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Los retos que no se quitaron, y si alcanzan las preguntas.
 *
 * @phpstan-type Topics array<string, array{id: string, unit: string, title: string, path: string, course_id: string|null, counts: array<int, int>}>
 * @phpstan-type Challenge array{id: string, title: string, description: string, level: int, topic_ids: list<string>, topics: list<string>, questions: int, goal: int, minutes: int|null, points: int, status: string, author: string, enough: bool, badge: array{id: string, name: string, drawing: string, color: int}}
 */
final readonly class ChallengeList
{
    /**
     * @param  Topics  $topics  los temas que puede usar quien mira
     * @return list<Challenge>
     */
    public function all(array $topics): array
    {
        $chosen = DB::table('challenge_skills')->get(['challenge_id', 'skill_id'])->groupBy('challenge_id');

        return array_values(DB::table('challenges as c')->join('badges as b', 'b.id', '=', 'c.badge_id')->where('c.status', '<>', 'ARCHIVED')->orderBy('c.level')->orderBy('c.created_at')
            ->get(['c.*', 'b.name', 'b.drawing', 'b.color'])->map(function (stdClass $c) use ($topics, $chosen): array {
                $ids = array_values($chosen->get($c->id)?->pluck('skill_id')->all() ?? []);
                $visible = array_values(array_intersect(array_keys($topics), $ids));

                return [
                    'id' => $c->id, 'title' => $c->title, 'description' => $c->description, 'level' => $c->level, 'topic_ids' => $visible, 'topics' => array_map(fn (string $id): string => $topics[$id]['title'], $visible),
                    'questions' => $c->question_count, 'goal' => $c->goal_percent, 'minutes' => $c->minutes, 'points' => $c->points, 'status' => $c->status, 'author' => $c->created_by,
                    'enough' => self::available($topics, $ids, $c->level) >= $c->question_count,
                    'badge' => ['id' => $c->badge_id, 'name' => $c->name, 'drawing' => $c->drawing, 'color' => $c->color],
                ];
            })->all());
    }

    /**
     * @param  Topics  $topics
     * @param  list<string>  $ids
     */
    public static function available(array $topics, array $ids, int $level): int
    {
        return array_sum(array_map(fn (string $id): int => $topics[$id]['counts'][$level] ?? 0, $ids));
    }
}
