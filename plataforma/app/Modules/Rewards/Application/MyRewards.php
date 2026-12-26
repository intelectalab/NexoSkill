<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Questions\Application\Contracts\ChallengeBank;
use App\Modules\Rewards\Domain\BadgeRule;
use App\Shared\Tenancy\TenantContext;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Los puntos, los retos y las insignias de un alumno, y sus intentos. */
final readonly class MyRewards
{
    public function __construct(private TenantContext $context, private CourseDirectory $courses, private ChallengeBank $bank, private Awards $awards, private Measures $measures, private ChallengeList $list) {}

    /** @return array<string, mixed> los de todos sus cursos o, con uno, los de ese curso y los que son para todos */
    public function show(string $studentId, ?string $courseId = null): array
    {
        return $this->asServer(function () use ($studentId, $courseId): array {
            $this->closeLate($studentId);
            $courses = $this->courses->attended($studentId);
            $earned = DB::table('user_badges')->where('user_id', $studentId)->pluck('earned_at', 'badge_id')->all();
            $attempts = $this->bank->attempts($studentId);
            abort_if($courseId !== null && ! isset($courses[$courseId]), 404);
            $topics = $this->bank->topics(array_keys($courses));

            $challenges = [];
            foreach ($this->list->all($topics) as $c) {
                if ($courseId !== null && ! self::fits(array_map(fn (string $id): ?string => $topics[$id]['course_id'], $c['topic_ids']), $courseId)) {
                    continue;
                }
                $mine = $attempts[$c['id']] ?? ['open' => null, 'tries' => 0, 'best' => null];
                $won = isset($earned[$c['badge']['id']]);
                // Sin preguntas suficientes en lo que puede ver, no hay reto. Lo que ganó o dejó a medias sigue a la vista
                if (($c['status'] === 'PUBLISHED' && $c['enough']) || $won || $mine['open'] !== null) {
                    $challenges[] = [
                        ...array_intersect_key($c, array_flip(['id', 'title', 'description', 'level', 'topics', 'questions', 'goal', 'minutes', 'points', 'badge'])),
                        'state' => match (true) {
                            $mine['open'] !== null => 'OPEN',
                            $won => 'WON',
                            $mine['tries'] > 0 => 'TRIED',
                            default => 'NEW',
                        },
                        'won' => $won, 'best' => $mine['best'], 'playable' => $mine['open'] !== null || ($c['status'] === 'PUBLISHED' && $c['enough']),
                    ];
                }
            }

            $measure = $this->measures->of([$studentId])[$studentId];
            $badges = DB::table('badges')->whereNotNull('rule')->where(fn (Builder $q) => $q->whereIn('id', array_keys($earned))
                ->orWhere(fn (Builder $w) => $w->whereNull('archived_at')->where('is_active', true)->where(fn (Builder $x) => $x->whereNull('course_id')->orWhereIn('course_id', array_keys($courses)))))
                ->when($courseId !== null, fn (Builder $q) => $q->where(fn (Builder $w) => $w->whereNull('course_id')->orWhere('course_id', $courseId)))
                ->orderBy('created_at')->get();

            return [
                'points' => (int) DB::table('reward_points')->where('user_id', $studentId)->sum('points'),
                'challenges' => $challenges,
                'badges' => array_values($badges->map(fn (stdClass $b): array => [
                    'id' => $b->id, 'name' => $b->name, 'description' => $b->description, 'drawing' => $b->drawing, 'color' => $b->color, 'rule' => $b->rule, 'goal' => $b->goal, 'course' => $courses[$b->course_id] ?? null,
                    'value' => min($b->goal, BadgeRule::from($b->rule)->value($measure, $b->course_id)), 'earned_at' => $earned[$b->id] ?? null,
                ])->all()),
            ];
        });
    }

    /**
     * Un reto con temas de otro curso se ve en ese otro.
     *
     * @param  list<string|null>  $from  de qué curso es cada tema; null: del banco general
     */
    private static function fits(array $from, string $courseId): bool
    {
        $named = array_filter($from);

        return $named === [] || in_array($courseId, $named, true);
    }

    /** @return array<string, mixed> */
    public function start(string $studentId, string $challengeId): array
    {
        return $this->asServer(function () use ($studentId, $challengeId): array {
            $this->closeLate($studentId);
            $c = DB::table('challenges')->where('id', $challengeId)->where('status', 'PUBLISHED')->first() ?? abort(404);
            $topics = array_values(DB::table('challenge_skills')->where('challenge_id', $challengeId)->pluck('skill_id')->all());

            return $this->view($studentId, $this->bank->start($studentId, $challengeId, $topics, $c->level, array_keys($this->courses->attended($studentId)), $c->question_count, $c->minutes));
        });
    }

    /** @return array<string, mixed> */
    public function open(string $studentId, string $attemptId): array
    {
        return $this->asServer(function () use ($studentId, $attemptId): array {
            $this->closeLate($studentId);

            return $this->view($studentId, $attemptId);
        });
    }

    /**
     * @param  array<array-key, mixed>  $response
     * @return array{result: array<string, mixed>, finished: bool, prize: bool} prize: con esta respuesta ganó el premio
     */
    public function answer(string $studentId, string $attemptId, string $questionItemId, string $key, array $response): array
    {
        // Se cierra aparte: si después la respuesta se rechaza por tardía, el cierre queda
        $this->asServer(fn () => $this->closeLate($studentId));

        return $this->asServer(function () use ($studentId, $attemptId, $questionItemId, $key, $response): array {
            $done = $this->bank->answer($studentId, $attemptId, $questionItemId, $key, $response);

            return ['result' => $done['result'], 'finished' => $done['finished'], 'prize' => $done['closed'] !== null && $this->reward($studentId, $done['closed'])];
        });
    }

    /** @return array<string, mixed> */
    public function finish(string $studentId, string $attemptId): array
    {
        return $this->asServer(function () use ($studentId, $attemptId): array {
            $closed = $this->bank->finish($studentId, $attemptId);
            $prize = $closed !== null && $this->reward($studentId, $closed);

            return [...$this->view($studentId, $attemptId), 'prize' => $prize];
        });
    }

    private function closeLate(string $studentId): void
    {
        foreach ($this->bank->closeLate($studentId) as $closed) {
            $this->reward($studentId, $closed);
        }
    }

    /** @param array{challenge_id: string, percent: float} $closed */
    private function reward(string $studentId, array $closed): bool
    {
        $challenge = DB::table('challenges')->where('id', $closed['challenge_id'])->sole(['id', 'goal_percent', 'points', 'badge_id']);

        return $closed['percent'] >= $challenge->goal_percent && $this->awards->challenge($studentId, $challenge);
    }

    /** @return array<string, mixed> */
    private function view(string $studentId, string $attemptId): array
    {
        $attempt = $this->bank->open($studentId, $attemptId);
        $c = DB::table('challenges as c')->join('badges as b', 'b.id', '=', 'c.badge_id')->where('c.id', $attempt['challenge_id'])
            ->sole(['c.id', 'c.title', 'c.goal_percent', 'c.points', 'c.status', 'b.name', 'b.drawing', 'b.color']);
        unset($attempt['challenge_id']);

        return [...$attempt, 'won' => $attempt['percent'] !== null && $attempt['percent'] >= $c->goal_percent, 'prize' => false,
            'challenge' => ['id' => $c->id, 'title' => $c->title, 'goal' => $c->goal_percent, 'points' => $c->points, 'playable' => $c->status === 'PUBLISHED', 'badge' => ['name' => $c->name, 'drawing' => $c->drawing, 'color' => $c->color]]];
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
