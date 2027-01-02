<?php

declare(strict_types=1);

namespace App\Modules\Billing\Application;

use App\Modules\Billing\Application\Contracts\ActiveStudents;
use App\Modules\Billing\Domain\PlanKeys;
use Illuminate\Support\Facades\DB;
use stdClass;

/** Lo que la institución ve de su plan: qué trae, cuánto usa, cuándo renueva y qué pagó. */
final readonly class PlanReport
{
    public function __construct(private ActiveStudents $students) {}

    /** @return array<string, mixed>|null nulo: es anterior a los planes y no tiene límites */
    public function show(): ?array
    {
        $s = self::subscription();
        if ($s === null) {
            return null;
        }
        $limits = [];
        foreach (PlanKeys::all() as $key) {
            $cap = DB::scalar('select app.limit_of(?)', [$key]);
            $limits[$key] = $cap === null ? null : (int) $cap;
        }

        return [
            'name' => $s->plan_name, 'state' => $s->state, 'trial' => $s->is_trial, 'price' => (float) $s->price, 'period' => $s->period, 'ends_on' => $s->ends_on,
            // Desde cuándo nadie podría entrar, si no se renueva
            'closes_on' => $s->closes_on,
            'usage' => array_map(fn (string $key): array => ['key' => $key, 'name' => PlanKeys::name($key), 'used' => self::used($key), 'limit' => $limits[$key]], array_keys(PlanKeys::COUNTED)),
            // Lo que entregan los alumnos se mide aparte: no cuenta en el espacio del plan
            'student_files_mb' => self::used('STUDENT_FILES_MB'),
            'months' => $this->students->months(DB::connection(), (string) $s->tenant_id),
            'thanks' => self::extras($s, $limits),
            'amounts' => array_map(fn (string $key): array => ['key' => $key, 'name' => PlanKeys::name($key), 'limit' => $limits[$key]], self::ready(PlanKeys::AMOUNTS)),
            'features' => array_map(fn (string $key): array => ['key' => $key, 'name' => PlanKeys::name($key), 'on' => $limits[$key] !== 0], self::ready(PlanKeys::FEATURES)),
            'next' => $s->next_limits_on === null || $s->next_limits_on <= $s->today ? null : ['on' => $s->next_limits_on, 'note' => $s->next_limits_note, 'changes' => self::changes($limits, json_decode((string) $s->next_limits_json, true))],
            'payments_total' => DB::table('tenant_payments')->whereNull('voided_at')->count(),
            'payments' => DB::table('tenant_payments')->whereNull('voided_at')->orderByDesc('created_at')->limit(24)->get(['id', 'plan_name', 'amount', 'method', 'reference', 'paid_on', 'covers_from', 'covers_to'])
                ->map(fn (stdClass $p): array => [...(array) $p, 'amount' => (float) $p->amount])->all(),
            'plans' => json_decode((string) DB::scalar('select app.offered_plans(?)', [DB::table('tenants')->value('kind')]), true),
        ];
    }

    /**
     * Lo que se le dio por encima de su plan: a un docente que presentó NexoSkill se le agradece así.
     *
     * @param  array<string, int|null>  $limits
     * @return list<array{key: string, name: string, limit: int|null, until: string|null}>
     */
    private static function extras(stdClass $s, array $limits): array
    {
        /** @var array<string, int|null> $own */
        $own = json_decode((string) ($s->next_limits_on !== null && $s->next_limits_on <= $s->today ? $s->next_limits_json : $s->limits_json), true);
        $until = json_decode((string) DB::scalar('select app.limit_extras()'), true);
        $found = [];
        foreach ($until as $key => $day) {
            $cap = PlanKeys::in($own, $key);
            if (in_array($key, PlanKeys::notYet(), true) || $cap === null || ($limits[$key] !== null && $limits[$key] <= $cap)) {
                continue;
            }
            $found[] = ['key' => $key, 'name' => PlanKeys::name($key), 'limit' => isset(PlanKeys::FEATURES[$key]) ? null : $limits[$key], 'until' => $day];
        }

        return $found;
    }

    /**
     * Lo que ya funciona: no se le cuenta a nadie que tiene algo que todavía no puede usar.
     *
     * @param  array<string, string>  $keys
     * @return list<string>
     */
    private static function ready(array $keys): array
    {
        return array_values(array_diff(array_keys($keys), PlanKeys::notYet()));
    }

    /** @return stdClass|null con su estado de hoy */
    public static function subscription(): ?stdClass
    {
        return DB::table('tenant_subscriptions')->first(['*', DB::raw('app.plan_state(tenant_id) as state'), DB::raw('app.plan_today(tenant_id) as today'), DB::raw('ends_on + case when is_trial then 31 else 46 end as closes_on')]);
    }

    public static function used(string $key): int
    {
        return (int) DB::scalar('select app.plan_used(app.tenant_id(), ?)', [$key]);
    }

    /**
     * @param  array<string, int|null>  $now
     * @param  array<string, int|null>  $next
     * @return list<string> «Cursos: de 5 a 3»
     */
    public static function changes(array $now, array $next): array
    {
        $found = [];
        foreach ($now as $key => $value) {
            $then = PlanKeys::in($next, $key);
            if ($then !== $value) {
                $found[] = isset(PlanKeys::FEATURES[$key]) ? PlanKeys::name($key).($then === 0 ? ': deja de incluirse' : ': se incluye')
                    : PlanKeys::name($key).': de '.self::said($key, $value).' a '.self::said($key, $then);
            }
        }

        return $found;
    }

    private static function said(string $key, ?int $value): string
    {
        return $value === null ? 'sin límite' : PlanKeys::amount($key, $value);
    }
}
