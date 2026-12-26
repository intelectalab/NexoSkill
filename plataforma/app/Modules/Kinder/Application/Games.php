<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Application;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Kinder\Domain\Game;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Lo que un niño lleva ganado en los juegos listos. */
final readonly class Games
{
    public function __construct(private TenantContext $context, private ChildClassrooms $classrooms, private StudentDirectory $people, private PlayTime $time) {}

    /** @return array{age_group: int, room: string|null, results: list<array{world: string, stop: int, stars: int}>, stickers: list<string>, today: list<array{world: string, stop: int, due_on: string, done: bool}>, time: array{limit: int, minutes: int, over: bool}} */
    public function of(string $studentId): array
    {
        $age = Game::ageGroup($this->people->age($studentId));
        $rooms = $this->classrooms->roomsOf($studentId);
        $rows = DB::table('kid_game_results')->where('user_id', $studentId)->orderBy('first_at')->get();
        $mine = $rows->where('age_group', $age)->values();
        $done = $mine->mapWithKeys(fn (stdClass $r): array => ["$r->world$r->stop" => true])->all();

        return [
            'age_group' => $age,
            'room' => array_values($rooms)[0] ?? null,
            'results' => array_values($mine->map(fn (stdClass $r): array => ['world' => (string) $r->world, 'stop' => (int) $r->stop, 'stars' => (int) $r->stars])->all()),
            'stickers' => array_values($rows->pluck('sticker')->filter()->map(fn (mixed $s): string => (string) $s)->all()),
            'today' => array_values(DB::table('kid_game_tasks')->whereIn('group_id', array_keys($rooms))->where('due_on', '>=', $this->time->today())->orderBy('created_at')->get(['world', 'stop', 'due_on'])
                ->unique(fn (stdClass $t): string => "$t->world$t->stop")
                ->map(fn (stdClass $t): array => ['world' => (string) $t->world, 'stop' => (int) $t->stop, 'due_on' => (string) $t->due_on, 'done' => isset($done["$t->world$t->stop"])])->all()),
            'time' => $this->time->of($studentId),
        ];
    }

    /**
     * Lo que ve su familia. Quien llama ya comprobó el vínculo; la base no deja a un apoderado leer estas tablas.
     *
     * @return array{age_group: int, today: list<array{world: string, stop: int, due_on: string, done: bool}>, time: array{limit: int, minutes: int, over: bool}, choices: list<int>}
     */
    public function atHome(string $studentId): array
    {
        $all = $this->context->elevate(fn (): array => $this->of($studentId));

        return ['age_group' => $all['age_group'], 'today' => $all['today'], 'time' => $all['time'], 'choices' => PlayTime::CHOICES];
    }

    /** @return array{stars: int, sticker: string|null} lo que ganó esta vez; la figurita, solo la primera */
    public function finish(string $studentId, string $world, int $stop, int $slips): array
    {
        $age = Game::ageGroup($this->people->age($studentId));
        $stars = Game::stars($slips);
        $game = ['user_id' => $studentId, 'age_group' => $age, 'world' => $world, 'stop' => $stop];

        return DB::transaction(function () use ($game, $studentId, $stars, $slips): array {
            // Dos tabletas a la vez no ganan la misma figurita
            DB::select('select pg_advisory_xact_lock(hashtextextended(?, 55))', [$studentId]);
            $before = DB::table('kid_game_results')->where($game)->first(['stars', 'plays', 'slips']);
            if ($before !== null) {
                DB::table('kid_game_results')->where($game)->update(['stars' => max($stars, (int) $before->stars), 'plays' => $before->plays + 1, 'slips' => $before->slips + $slips, 'last_at' => now()]);

                return ['stars' => $stars, 'sticker' => null];
            }
            /** @var list<string> $won */
            $won = DB::table('kid_game_results')->where('user_id', $studentId)->whereNotNull('sticker')->pluck('sticker')->all();
            $sticker = Game::nextSticker($won);
            DB::table('kid_game_results')->insert([...$game, 'tenant_id' => $this->context->tenantId(), 'stars' => $stars, 'slips' => $slips, 'sticker' => $sticker]);

            return ['stars' => $stars, 'sticker' => $sticker];
        });
    }
}
