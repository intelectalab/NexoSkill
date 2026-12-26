<?php

declare(strict_types=1);

namespace App\Modules\Assessment\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/** Los grupos de una tarea que se entrega entre varios. */
final readonly class TaskTeams
{
    public function __construct(private TenantContext $context) {}

    /** @return array{id: string, name: string, members: list<string>}|null el de esa persona, con ella incluida */
    public function of(string $itemId, string $studentId): ?array
    {
        return $this->context->elevate(function () use ($itemId, $studentId): ?array {
            $team = DB::table('task_team_members as m')->join('task_teams as t', 't.id', '=', 'm.team_id')->where('m.task_id', $itemId)->where('m.student_id', $studentId)->first(['t.id', 't.name']);
            if ($team === null) {
                return null;
            }
            /** @var list<string> $members */
            $members = DB::table('task_team_members')->where('team_id', $team->id)->orderBy('student_id')->pluck('student_id')->all();

            return ['id' => $team->id, 'name' => $team->name, 'members' => $members];
        });
    }

    /** @return list<array{id: string, name: string, members: list<string>}> */
    public function list(string $itemId): array
    {
        $members = DB::table('task_team_members')->where('task_id', $itemId)->get(['team_id', 'student_id'])->groupBy('team_id');

        return array_values(DB::table('task_teams')->where('task_id', $itemId)->orderBy('position')->get(['id', 'name'])
            ->map(fn (stdClass $t): array => ['id' => $t->id, 'name' => $t->name, 'members' => array_values($members->get($t->id)?->pluck('student_id')->all() ?? [])])->all());
    }

    /** @param list<array{name: string, members: list<string>}> $teams reemplazan a los que había; lo ya entregado no cambia */
    public function save(string $itemId, array $teams): void
    {
        DB::transaction(function () use ($itemId, $teams): void {
            DB::table('tasks')->where('id', $itemId)->lockForUpdate()->value('id');
            DB::table('task_teams')->where('task_id', $itemId)->delete();
            $tenant = $this->context->tenantId();
            foreach ($teams as $i => $team) {
                $id = (string) Str::uuid7();
                DB::table('task_teams')->insert(['id' => $id, 'tenant_id' => $tenant, 'task_id' => $itemId, 'name' => $team['name'], 'position' => $i + 1]);
                DB::table('task_team_members')->insert(array_map(fn (string $student): array => ['tenant_id' => $tenant, 'task_id' => $itemId, 'team_id' => $id, 'student_id' => $student], $team['members']));
            }
        });
    }
}
