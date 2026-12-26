<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Application;

use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Rewards\Domain\BadgeRule;
use App\Modules\Rewards\Domain\Events\BadgeEarned;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Entrega insignias y puntos. Lo ganado no se quita, y lo mismo no se paga dos veces. Quien llama ya tiene permiso de servidor. */
final readonly class Awards
{
    public const int LEVEL_POINTS = 10;

    public const int ERROR_POINTS = 5;

    public function __construct(private TenantContext $context, private Measures $measures, private StudentDirectory $people) {}

    public function level(string $studentId, string $topicId, int $level): void
    {
        $this->points($studentId, 'LEVEL', "$topicId:$level", self::LEVEL_POINTS);
    }

    public function corrected(string $studentId, string $questionId): void
    {
        $this->points($studentId, 'ERROR', $questionId, self::ERROR_POINTS);
    }

    /** @return bool falso si ese reto ya lo había ganado */
    public function challenge(string $studentId, stdClass $challenge): bool
    {
        return DB::transaction(function () use ($studentId, $challenge): bool {
            $first = $this->badge($studentId, $challenge->badge_id);
            if ($first && $challenge->points > 0) {
                $this->points($studentId, 'CHALLENGE', $challenge->id, $challenge->points);
            }

            return $first;
        });
    }

    /** Da las insignias que cumplen una regla. Null: mira a todos los alumnos. */
    public function badges(?string $studentId): void
    {
        $badges = DB::table('badges')->whereNotNull('rule')->where('is_active', true)->whereNull('archived_at')->get(['id', 'name', 'rule', 'goal', 'course_id']);
        if ($badges->isEmpty()) {
            return;
        }
        foreach (array_chunk($studentId === null ? $this->people->withRole('STUDENT') : [$studentId], 200) as $students) {
            $has = DB::table('user_badges')->whereIn('user_id', $students)->get(['user_id', 'badge_id'])->mapWithKeys(fn (stdClass $b): array => ["{$b->user_id}|{$b->badge_id}" => true]);
            foreach ($this->measures->of($students) as $student => $measure) {
                foreach ($badges as $badge) {
                    if (! $has->has("$student|{$badge->id}") && BadgeRule::from($badge->rule)->value($measure, $badge->course_id) >= $badge->goal && $this->badge($student, $badge->id)) {
                        event(new BadgeEarned($student, $badge->id, $badge->name));
                    }
                }
            }
        }
    }

    private function badge(string $studentId, string $badgeId): bool
    {
        return DB::table('user_badges')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'badge_id' => $badgeId]) === 1;
    }

    private function points(string $studentId, string $source, string $key, int $points): void
    {
        DB::table('reward_points')->insertOrIgnore(['tenant_id' => $this->context->tenantId(), 'user_id' => $studentId, 'source' => $source, 'source_key' => $key, 'points' => $points]);
    }
}
