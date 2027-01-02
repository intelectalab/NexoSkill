<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Billing\Application\Contracts\ActiveStudents;
use Illuminate\Database\Connection;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** El plan de cada cliente: cuál tiene, qué pagó, qué se le concedió y hasta cuándo. Todo queda en su auditoría. */
final readonly class ClientPlans
{
    /** Lo que vale cada periodo en meses, para sumar ingresos. Un ciclo se cuenta por sus días. */
    private const array MONTHS = ['MONTH' => 1, 'YEAR' => 12];

    public function __construct(private PlanStore $plans, private PlanCouponStore $coupons, private ActiveStudents $students) {}

    /** @return array<string, mixed> */
    public function show(string $tenant): array
    {
        $client = $this->db()->table('tenants')->where('id', $tenant)->first(['id', 'name', 'slug', 'status', 'created_at']) ?? abort(404);
        $s = $this->subscription($tenant);

        return [
            'id' => $client->id, 'name' => $client->name, 'slug' => $client->slug, 'status' => $client->status, 'created_at' => $client->created_at,
            'last_seen_at' => $this->db()->table('users')->where('tenant_id', $tenant)->max('last_seen_at'),
            'plan' => $s === null ? null : self::shown($s),
            'usage' => array_map(fn (stdClass $u): array => (array) $u, $this->db()->select("select k.key, app.plan_used(?, k.key) as used, app.plan_cap(?, k.key) as \"limit\" from unnest(array['STUDENTS','TEACHERS','COURSES','QUESTIONS','STORAGE_MB','EXAM_AT_ONCE']) with ordinality as k(key, n) order by k.n", [$tenant, $tenant])),
            'student_files_mb' => (int) $this->db()->scalar("select app.plan_used(?, 'STUDENT_FILES_MB')", [$tenant]),
            'months' => $this->students->months($this->db(), $tenant),
            'overrides' => $this->db()->table('tenant_limit_overrides as o')->join('platform_admins as a', 'a.id', '=', 'o.created_by')->where('o.tenant_id', $tenant)->orderBy('o.created_at')->get(['o.id', 'o.key', 'o.value', 'o.until', 'o.reason', 'a.full_name as by'])->all(),
            'payments_total' => $this->payments()->where('p.tenant_id', $tenant)->count(),
            'payments' => $this->payments()->where('p.tenant_id', $tenant)->limit(100)->get()->map(self::payment(...))->all(),
        ];
    }

    /**
     * Pone o cambia el plan sin cobrar: una prueba, un acuerdo o alguien que ya venía de antes.
     *
     * @param  array{plan_id: string, price: float, period: string, ends_on: string|null}  $data
     */
    public function put(string $tenant, array $data, ?string $adminId): void
    {
        $this->db()->transaction(function () use ($tenant, $data, $adminId): void {
            $this->db()->table('tenants')->where('id', $tenant)->lockForUpdate()->exists() || abort(404);
            $plan = $this->plan($data['plan_id']);
            $was = $this->subscription($tenant);
            $trial = $plan->trial_days !== null;
            $ends = $data['ends_on'] ?? ($trial ? $this->today($tenant)->addDays($plan->trial_days - 1)->toDateString() : null);
            if ($ends === null && $data['price'] > 0) {
                throw ValidationException::withMessages(['ends_on' => 'Elige hasta qué día está pagado.']);
            }
            $this->write($tenant, [
                'plan_id' => $plan->id, 'plan_name' => $plan->name, 'is_trial' => $trial, 'price' => $data['price'], 'period' => $data['period'],
                'started_on' => $was !== null && $was->plan_id === $plan->id ? $was->started_on : $this->today($tenant)->toDateString(), 'ends_on' => $ends,
                ...$this->photo($was, $plan->id),
            ]);
            self::audit($tenant, $adminId, 'institution.plan_set', ['plan' => $plan->name, 'ends_on' => $ends]);
        });
    }

    /**
     * El plan de prueba para instituciones o, para un docente, el de su cuenta personal, si hay uno que se ofrezca.
     *
     * @param  string|null  $adminId  nulo: se registró por su cuenta
     */
    public function startTrial(string $tenant, ?string $adminId, string $audience = 'INSTITUTION'): void
    {
        $plan = $this->db()->table('plans')->where('audience', $audience)->where('is_active', true)
            ->when($audience === 'INSTITUTION', fn (Builder $q) => $q->whereNotNull('trial_days'), fn (Builder $q) => $q->where('price_month', 0))->orderBy('position')->value('id');
        $plan === null || $this->put($tenant, ['plan_id' => $plan, 'price' => 0, 'period' => 'MONTH', 'ends_on' => null], $adminId);
    }

    /**
     * Registra un pago. Al renovar corre la fecha; al subir de plan a mitad del periodo, no.
     *
     * @param  array{kind: string, plan_id: string, amount: float, method: string, reference: string, paid_on: string, period: string, covers_to: string|null, coupon: string}  $data  coupon: vacío si no usó; el monto ya viene con el descuento
     */
    public function pay(string $tenant, array $data, string $adminId): void
    {
        try {
            $this->db()->transaction(function () use ($tenant, $data, $adminId): void {
                $this->db()->table('tenants')->where('id', $tenant)->lockForUpdate()->exists() || abort(404);
                $was = $this->subscription($tenant);
                $plan = $this->plan($data['plan_id']);
                $today = $this->today($tenant);
                if ($plan->trial_days !== null) {
                    throw ValidationException::withMessages(['plan_id' => 'Una prueba no se paga. Elige el plan que contrató.']);
                }
                $coupon = $data['coupon'] === '' ? null : $this->coupons->usable($data['coupon'], $tenant);
                if ($data['kind'] === 'UPGRADE') {
                    if ($was === null || $was->is_trial || $was->ends_on === null || $was->ends_on < $today->toDateString()) {
                        throw ValidationException::withMessages(['kind' => 'Solo se sube de plan dentro de un periodo pagado. Registra una renovación.']);
                    }
                    if ($plan->id === $was->plan_id) {
                        throw ValidationException::withMessages(['plan_id' => 'Ya tiene ese plan.']);
                    }
                    [$from, $to, $price, $period] = [$today->toDateString(), $was->ends_on, (float) ($was->period === 'YEAR' ? $plan->price_year ?? $plan->price_month * 12 : $plan->price_month), $was->period];
                } else {
                    // Lo atrasado también se usó: sigue desde donde venció. Desde una prueba, o si ya estaba cerrado el paso, desde hoy
                    $follows = $was !== null && ! $was->is_trial && $was->ends_on !== null && in_array($was->state, ['ACTIVE', 'LATE'], true);
                    $start = $follows ? Carbon::parse($was->ends_on)->addDay() : $today;
                    $end = match ($data['period']) {
                        'MONTH' => $start->copy()->addMonthNoOverflow()->subDay(), 'YEAR' => $start->copy()->addYearNoOverflow()->subDay(),
                        default => $data['covers_to'] === null ? throw ValidationException::withMessages(['covers_to' => 'Elige hasta qué día cubre el ciclo.']) : Carbon::parse($data['covers_to']),
                    };
                    if ($end->lt($start) || $end->lt($today)) {
                        throw ValidationException::withMessages(['covers_to' => 'Ese periodo ya pasó. Elige una fecha que esté por venir.']);
                    }
                    // El cupón rebaja este pago, no los que vienen: la suscripción guarda el precio entero
                    [$from, $to, $price, $period] = [$start->toDateString(), $end->toDateString(), $coupon === null ? $data['amount'] : round($data['amount'] * 100 / (100 - $coupon['percent']), 2), $data['period']];
                }
                $this->db()->table('tenant_payments')->insert(['tenant_id' => $tenant, 'plan_name' => $plan->name, 'kind' => $data['kind'], 'amount' => $data['amount'], 'method' => $data['method'], 'reference' => $data['reference'],
                    'paid_on' => $data['paid_on'], 'covers_from' => $from, 'covers_to' => $to, 'before_json' => json_encode($was === null ? new stdClass : array_diff_key((array) $was, ['state' => 1]), JSON_THROW_ON_ERROR), 'created_by' => $adminId,
                    'coupon_id' => $coupon['id'] ?? null, 'coupon_code' => $coupon['code'] ?? null, 'percent_off' => $coupon['percent'] ?? null]);
                $this->write($tenant, ['plan_id' => $plan->id, 'plan_name' => $plan->name, 'is_trial' => false, 'price' => $price, 'period' => $period,
                    'started_on' => $was !== null && $was->plan_id === $plan->id ? $was->started_on : $from, 'ends_on' => $to, ...$this->photo($was, $plan->id)]);
                self::audit($tenant, $adminId, 'institution.plan_paid', ['plan' => $plan->name, 'amount' => $data['amount'], 'until' => $to]);
            });
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['reference' => 'Ese número de operación ya está registrado.']);
        }
    }

    /** Solo el último: los anteriores ya tienen otros encima. Deja la suscripción como estaba. */
    public function void(string $tenant, string $payment, string $reason, string $adminId): void
    {
        $this->db()->transaction(function () use ($tenant, $payment, $reason, $adminId): void {
            $this->db()->table('tenants')->where('id', $tenant)->lockForUpdate()->exists() || abort(404);
            $last = $this->db()->table('tenant_payments')->where('tenant_id', $tenant)->whereNull('voided_at')->orderByDesc('created_at')->first() ?? abort(404);
            if ($last->id !== $payment) {
                throw ValidationException::withMessages(['reason' => 'Solo se puede anular el último pago registrado.']);
            }
            $this->db()->table('tenant_payments')->where('id', $payment)->update(['voided_at' => now(), 'void_reason' => $reason]);
            $before = json_decode($last->before_json, true);
            $before === [] ? $this->db()->table('tenant_subscriptions')->where('tenant_id', $tenant)->delete() : $this->write($tenant, array_diff_key($before, ['tenant_id' => 1]));
            self::audit($tenant, $adminId, 'institution.plan_payment_voided', ['reason' => $reason]);
        });
    }

    /** @param array{key: string, value: int|null, until: string|null, reason: string} $data */
    public function grant(string $tenant, array $data, string $adminId): void
    {
        $this->subscription($tenant) ?? throw ValidationException::withMessages(['key' => 'Primero ponle un plan: sin plan no tiene límites.']);
        $this->db()->transaction(function () use ($tenant, $data, $adminId): void {
            $this->db()->table('tenant_limit_overrides')->upsert([[...$data, 'tenant_id' => $tenant, 'created_by' => $adminId, 'created_at' => now()]], ['tenant_id', 'key'], ['value', 'until', 'reason', 'created_by', 'created_at']);
            self::audit($tenant, $adminId, 'institution.limit_granted', $data);
        });
    }

    public function removeGrant(string $tenant, string $grant, string $adminId): void
    {
        $this->db()->transaction(function () use ($tenant, $grant, $adminId): void {
            $key = $this->db()->table('tenant_limit_overrides')->where('tenant_id', $tenant)->where('id', $grant)->value('key') ?? abort(404);
            $this->db()->table('tenant_limit_overrides')->where('id', $grant)->delete();
            self::audit($tenant, $adminId, 'institution.limit_removed', ['key' => $key]);
        });
    }

    /**
     * Cobros: lo que entra cada mes, lo vencido y todos los pagos.
     *
     * @return array<string, mixed>
     */
    public function money(): array
    {
        $clients = $this->clients();
        $paying = array_values(array_filter($clients, fn (array $c): bool => in_array($c['plan']['state'] ?? null, ['ACTIVE', 'LATE'], true) && $c['plan']['price'] > 0));
        $monthly = array_sum(array_map(fn (array $c): float => self::monthly($c['plan']), $paying));
        $overdue = array_values(array_filter($clients, fn (array $c): bool => ! ($c['plan']['trial'] ?? true) && in_array($c['plan']['state'], ['LATE', 'READ_ONLY'], true)));

        return [
            'monthly' => round($monthly, 2), 'yearly' => round($monthly * 12, 2), 'per_client' => $paying === [] ? null : round($monthly / count($paying), 2),
            'overdue' => round(array_sum(array_map(fn (array $c): float => $c['plan']['price'], $overdue)), 2),
            'late' => $overdue,
            'payments_total' => $this->payments()->count(),
            'payments' => $this->payments()->limit(500)->get()->map(self::payment(...))->all(),
        ];
    }

    /**
     * Cada cliente con su plan y lo que usa.
     *
     * @param  string|null  $only  solo ese
     * @return list<array<string, mixed>>
     */
    public function clients(?string $only = null): array
    {
        return array_values(array_map(function (stdClass $r): array {
            return [
                'id' => $r->client, 'name' => $r->client_name, 'suspended' => $r->client_status !== 'ACTIVE', 'closed_on' => $r->closed_on, 'last_seen_at' => $r->last_seen_at,
                'plan' => $r->plan_id === null ? null : self::shown($r),
                // «enrolled»: los que tienen cuenta, hayan entrado o no. Solo «used» se compara con el plan
                'students' => ['used' => $r->students, 'enrolled' => $r->enrolled, 'limit' => $r->students_cap, 'stopped' => $r->students_most !== null && $r->students >= $r->students_most], 'storage_mb' => ['used' => $r->storage, 'limit' => $r->storage_cap],
            ];
        }, $this->db()->select("select t.id as client, t.name as client_name, t.status as client_status, t.closed_on, s.*, app.plan_state(t.id) as state, (select max(u.last_seen_at) from users u where u.tenant_id = t.id) as last_seen_at,
            app.plan_used(t.id, 'STUDENTS') as students, app.plan_cap(t.id, 'STUDENTS') as students_cap, app.student_ceiling(t.id) as students_most,
            (select count(distinct u.id) from users u join user_roles x on x.tenant_id = u.tenant_id and x.user_id = u.id join roles r on r.tenant_id = x.tenant_id and r.id = x.role_id where u.tenant_id = t.id and r.base_role = 'STUDENT' and u.status in ('ACTIVE','INVITED')) as enrolled, app.plan_used(t.id, 'STORAGE_MB') as storage, app.plan_cap(t.id, 'STORAGE_MB') as storage_cap
            from tenants t left join tenant_subscriptions s on s.tenant_id = t.id where t.id = coalesce(?::uuid, t.id) order by t.name", [$only])));
    }

    /** @param array<string, mixed> $changes */
    public static function audit(string $tenant, ?string $adminId, string $action, array $changes): void
    {
        DB::connection('pgsql_platform')->table('audit_events')->insert(['tenant_id' => $tenant, 'platform_admin_id' => $adminId, 'action' => $action, 'subject_type' => 'institution', 'subject_id' => $tenant,
            'changes_json' => json_encode($changes, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), 'ip_address' => request()->ip()]);
    }

    private function subscription(string $tenant): ?stdClass
    {
        return $this->db()->table('tenant_subscriptions')->where('tenant_id', $tenant)->first(['*', $this->db()->raw('app.plan_state(tenant_id) as state')]);
    }

    /**
     * Los límites con los que queda. Quien sigue en su plan conserva lo que tenía, y gana lo que el plan haya mejorado.
     *
     * @return array<string, string|null>
     */
    private function photo(?stdClass $was, string $plan): array
    {
        $limits = $this->plans->limits($plan);
        if ($was === null || $was->plan_id !== $plan) {
            return ['limits_json' => json_encode($limits, JSON_THROW_ON_ERROR), 'next_limits_json' => null, 'next_limits_on' => null, 'next_limits_note' => null];
        }
        foreach ($this->plans->complete($was->limits_json) as $key => $value) {
            if (array_key_exists($key, $limits) && $limits[$key] !== null) {
                $limits[$key] = $value === null ? null : max($value, $limits[$key]);
            }
        }

        return ['limits_json' => json_encode($limits, JSON_THROW_ON_ERROR)];
    }

    /** @param array<string, mixed> $values */
    private function write(string $tenant, array $values): void
    {
        $this->db()->table('tenant_subscriptions')->updateOrInsert(['tenant_id' => $tenant], $values);
    }

    private function plan(string $id): stdClass
    {
        return $this->db()->table('plans')->where('id', $id)->where('is_active', true)->first() ?? throw ValidationException::withMessages(['plan_id' => 'Elige un plan que se ofrezca.']);
    }

    private function today(string $tenant): Carbon
    {
        return Carbon::parse((string) $this->db()->scalar('select app.plan_today(?)', [$tenant]));
    }

    private function payments(): Builder
    {
        return $this->db()->table('tenant_payments as p')->join('tenants as t', 't.id', '=', 'p.tenant_id')->join('platform_admins as a', 'a.id', '=', 'p.created_by')->orderByDesc('p.created_at')
            ->select(['p.id', 'p.tenant_id', 't.name as client', 'p.plan_name', 'p.kind', 'p.amount', 'p.method', 'p.reference', 'p.paid_on', 'p.covers_from', 'p.covers_to', 'p.voided_at', 'p.void_reason', 'p.coupon_code', 'p.percent_off', 'a.full_name as by']);
    }

    /** @return array<string, mixed> */
    private static function payment(stdClass $p): array
    {
        return [...(array) $p, 'amount' => (float) $p->amount];
    }

    /** @return array<string, mixed> */
    private static function shown(stdClass $s): array
    {
        return ['id' => $s->plan_id, 'name' => $s->plan_name, 'state' => $s->state, 'trial' => $s->is_trial, 'price' => (float) $s->price, 'period' => $s->period, 'started_on' => $s->started_on, 'ends_on' => $s->ends_on,
            'next_on' => $s->next_limits_on, 'next_note' => $s->next_limits_note];
    }

    /**
     * Lo que entra al mes por ese plan.
     *
     * @param  array<string, mixed>  $plan
     */
    public static function monthly(array $plan): float
    {
        $months = self::MONTHS[$plan['period']] ?? max(1, round(Carbon::parse($plan['started_on'])->diffInDays(Carbon::parse($plan['ends_on'])) / 30));

        return $plan['price'] / $months;
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
