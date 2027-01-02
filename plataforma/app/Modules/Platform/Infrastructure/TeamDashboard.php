<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Shared\Trend;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Cómo va NexoSkill hoy. Cada quien recibe solo lo que su rol le deja ver. */
final readonly class TeamDashboard
{
    private const string ZONE = 'America/Lima';

    public function __construct(private ClientPlans $plans) {}

    /** @return array<string, mixed> */
    public function of(PlatformAdmin $me, int $days): array
    {
        $sees = $me->may('institutions.view') || $me->may('billing') || $me->may('plans');

        return [
            'clients' => $sees ? $this->clients() : null,
            'money' => $me->may('billing') ? $this->money($days) : null,
            'sales' => $me->may('leads') ? $this->sales() : null,
            'support' => $me->may('support.all') ? $this->support() : null,
        ];
    }

    /** @return array<string, mixed> */
    private function clients(): array
    {
        $institutions = $this->db()->table('tenants')->where('kind', 'INSTITUTION')->pluck('id')->flip();
        $all = array_values(array_filter($this->plans->clients(), fn (array $c): bool => ! $c['suspended'] && $institutions->has($c['id'])));
        $near = fn (array $c): bool => array_any([$c['students'], $c['storage_mb']], fn (array $u): bool => $u['limit'] !== null && $u['limit'] > 0 && $u['used'] >= $u['limit'] * 0.8);
        $byPlan = [];
        foreach ($all as $c) {
            $name = $c['plan']['name'] ?? '';
            $byPlan[$name] = ($byPlan[$name] ?? 0) + 1;
        }
        arsort($byPlan);
        $top = $all;
        usort($top, fn (array $a, array $b): int => $b['students']['used'] <=> $a['students']['used']);

        return [
            'active' => count($all),
            'trials' => count(array_filter($all, fn (array $c): bool => ($c['plan']['trial'] ?? false) && $c['plan']['state'] === 'TRIAL')),
            'students' => array_sum(array_map(fn (array $c): int => (int) $c['students']['enrolled'], $all)),
            'near' => count(array_filter($all, $near)),
            'late' => count(array_filter($all, fn (array $c): bool => ! ($c['plan']['trial'] ?? true) && in_array($c['plan']['state'], ['LATE', 'READ_ONLY', 'ENDED'], true))),
            'plans' => array_map(fn (int|string $name, int $n): array => ['name' => (string) $name, 'count' => $n], array_keys($byPlan), $byPlan),
            'top' => array_map(fn (array $c): array => ['id' => $c['id'], 'name' => $c['name'], ...$c['students']], array_slice($top, 0, 5)),
        ];
    }

    /** @return array<string, mixed> */
    private function money(int $days): array
    {
        $trend = Trend::in($days, self::ZONE);
        $money = $this->plans->money();

        /** @var list<object{at: string, value: string}> $paid */
        $paid = $this->db()->table('tenant_payments')->whereNull('voided_at')->where('paid_on', '>=', $trend->since()->toDateString())->get([$this->db()->raw("(paid_on + time '12:00') at time zone 'America/Lima' as at"), 'amount as value'])->all();

        // Un pago tiene día, no hora: al mediodía cae en el mismo día en cualquier zona de aquí
        return [
            'monthly' => $money['monthly'], 'overdue' => $money['overdue'],
            'paid' => $trend->show($paid),
        ];
    }

    /** @return array<string, mixed> */
    private function sales(): array
    {
        $stages = $this->db()->table('platform_leads_stages as s')->leftJoin('platform_leads as l', 'l.stage_id', '=', 's.id')->whereNotIn('s.kind', ['WON', 'LOST'])->groupBy('s.id', 's.name', 's.position')->orderBy('s.position')
            ->get(['s.name', $this->db()->raw('count(l.id) as n'), $this->db()->raw('coalesce(sum(l.amount), 0) as amount')]);
        $late = (int) $this->db()->scalar("select (select count(*) from platform_clients_tasks where done_at is null and due_on < (now() at time zone 'America/Lima')::date)
            + (select count(*) from platform_leads_tasks k join platform_leads l on l.id = k.lead_id join platform_leads_stages s on s.id = l.stage_id where k.done_at is null and s.kind not in ('WON','LOST') and k.due_on < (now() at time zone 'America/Lima')::date)");

        return ['open' => (int) $stages->sum('n'), 'amount' => (float) $stages->sum('amount'), 'late' => $late,
            'stages' => array_values($stages->map(fn (stdClass $s): array => ['name' => $s->name, 'count' => (int) $s->n])->all())];
    }

    /** @return array{open: int, waiting: int} */
    private function support(): array
    {
        $open = $this->db()->table('support_tickets')->where('scope', 'PLATFORM')->whereNull('merged_into')->whereNotIn('status', ['SOLVED', 'CLOSED']);

        return ['open' => (clone $open)->count(), 'waiting' => $open->where('status', '<>', 'WAITING')->count()];
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
