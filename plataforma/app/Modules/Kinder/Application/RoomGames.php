<?php

declare(strict_types=1);

namespace App\Modules\Kinder\Application;

use App\Modules\Courses\Application\Contracts\ChildClassrooms;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Kinder\Domain\Game;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Los juegos que la maestra deja a su aula: aparecen en «Juegos de hoy» y los ve la familia. */
final readonly class RoomGames
{
    public function __construct(private TenantContext $context, private ChildClassrooms $classrooms, private StudentDirectory $people, private PlayTime $time) {}

    /** @return array{age_group: int, today: string, tasks: list<array{id: string, world: string, stop: int, due_on: string, children: int, missing: list<string>}>} */
    public function of(string $roomId): array
    {
        $children = $this->children($roomId);
        $ages = [];
        foreach ($children as $child) {
            $ages[$child] = Game::ageGroup($this->people->age($child));
        }
        // La edad del aula es la de la mayoría
        $many = array_count_values($ages);
        arsort($many);
        $names = array_map(fn (array $p): string => trim("{$p['first_name']} {$p['last_name']}"), $this->people->describe($children));
        $done = [];
        foreach (DB::table('kid_game_results')->whereIn('user_id', $children)->get(['user_id', 'age_group', 'world', 'stop']) as $r) {
            if ($ages[$r->user_id] === (int) $r->age_group) {
                $done["$r->world$r->stop"][$r->user_id] = true;
            }
        }
        $today = $this->time->today();

        return ['age_group' => array_key_first($many) ?? 0, 'today' => $today,
            'tasks' => array_values(DB::table('kid_game_tasks')->where('group_id', $roomId)->where('due_on', '>=', $today)->orderByDesc('created_at')->orderBy('id')->get()
                ->map(fn (stdClass $t): array => ['id' => (string) $t->id, 'world' => (string) $t->world, 'stop' => (int) $t->stop, 'due_on' => (string) $t->due_on, 'children' => count($children),
                    'missing' => array_values(array_diff_key($names, $done["$t->world$t->stop"] ?? []))])->all())];
    }

    public function assign(string $roomId, string $world, int $stop, string $dueOn, string $by): void
    {
        $this->children($roomId);
        $today = $this->time->today();
        if ($dueOn < $today) {
            throw ValidationException::withMessages(['due_on' => 'Esa fecha ya pasó.']);
        }
        DB::transaction(function () use ($roomId, $world, $stop, $dueOn, $by, $today): void {
            DB::select('select pg_advisory_xact_lock(hashtextextended(?, 56))', [$roomId]);
            if (DB::table('kid_game_tasks')->where(['group_id' => $roomId, 'world' => $world, 'stop' => $stop])->where('due_on', '>=', $today)->exists()) {
                throw ValidationException::withMessages(['stop' => 'Ese juego ya está asignado a esta aula.']);
            }
            DB::table('kid_game_tasks')->insert(['tenant_id' => $this->context->tenantId(), 'group_id' => $roomId, 'world' => $world, 'stop' => $stop, 'due_on' => $dueOn, 'created_by' => $by, 'created_at' => now()]);
        });
    }

    public function remove(string $roomId, string $taskId): void
    {
        $this->children($roomId);
        abort_if(DB::table('kid_game_tasks')->where('group_id', $roomId)->where('id', $taskId)->delete() === 0, 404);
    }

    /** @return list<string> los niños de esa aula, si quien pregunta la lleva */
    private function children(string $roomId): array
    {
        foreach ($this->classrooms->rooms() as $room) {
            if ($room['id'] === $roomId) {
                return $room['children'];
            }
        }
        abort(404);
    }
}
