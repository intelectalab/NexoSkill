<?php

declare(strict_types=1);

namespace App\Modules\Rewards\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/**
 * La tabla de posiciones de un curso, si su docente la encendió. Muestra a la persona y a quienes la rodean; nunca
 * dice quién va al final, ni siquiera a quien va al final.
 */
final readonly class Ranking
{
    private const int DAYS = 30;

    private const int AROUND = 2;

    /** Con menos, la tabla señala a alguien. */
    private const int FEWEST = 5;

    public function __construct(private TenantContext $context, private CourseDirectory $courses, private StudentDirectory $people) {}

    /** @return array{days: int, rows: list<array{place: int|null, name: string, points: int, me: bool}>}|null null: aquí no hay tabla */
    public function around(string $studentId, string $courseId): ?array
    {
        return $this->context->elevate(function () use ($studentId, $courseId): ?array {
            isset($this->courses->attended($studentId, 'practice')[$courseId]) || abort(404);
            if (! $this->courses->hasRanking($courseId)) {
                return null;
            }
            /** @var array<string, int> $points */
            $points = DB::table('reward_points')->whereIn('user_id', $this->courses->students($courseId))->where('earned_at', '>=', now()->subDays(self::DAYS))
                ->groupBy('user_id')->orderByDesc('total')->orderBy('user_id')->selectRaw('user_id, sum(points)::int as total')->pluck('total', 'user_id')->all();
            if (count($points) < self::FEWEST || ! isset($points[$studentId])) {
                return ['days' => self::DAYS, 'rows' => []];
            }
            $last = min($points);
            $places = array_map(fn (int $mine): int => 1 + count(array_filter($points, fn (int $other): bool => $other > $mine)), $points);
            $at = (int) array_search($studentId, array_keys($points), true);
            $near = array_slice($points, max(0, $at - self::AROUND), $at - max(0, $at - self::AROUND) + 1 + self::AROUND, true);
            $names = $this->people->describe(array_keys($near));
            $rows = [];
            foreach ($near as $id => $mine) {
                $isMe = $id === $studentId;
                if ($isMe || $mine > $last) {
                    $name = $names[$id] ?? ['first_name' => '', 'last_name' => ''];
                    $rows[] = ['place' => $mine > $last ? $places[$id] : null, 'name' => trim($name['first_name'].' '.mb_substr($name['last_name'], 0, 1).'.'), 'points' => $mine, 'me' => $isMe];
                }
            }

            return ['days' => self::DAYS, 'rows' => $rows];
        });
    }
}
