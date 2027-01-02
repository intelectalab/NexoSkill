<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Billing\Application\Contracts\PlanCatalog;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Los planes que se venden, sus límites y cuánto se usan. Un cambio rige para cuentas nuevas; a las demás se les anuncia. */
final readonly class PlanStore
{
    public const int NOTICE_DAYS = 30;

    public function __construct(private PlanCatalog $catalog) {}

    /** @return array<string, mixed> */
    public function all(): array
    {
        $limits = $this->db()->table('plan_limits')->get()->groupBy('plan_id');
        $use = $this->use();

        return [
            'plans' => $this->db()->table('plans')->orderBy('position')->orderBy('name')->get()->map(fn (stdClass $p): array => [
                'id' => $p->id, 'name' => $p->name, 'audience' => $p->audience, 'price_month' => (float) $p->price_month, 'price_year' => $p->price_year === null ? null : (float) $p->price_year,
                'trial_days' => $p->trial_days, 'public' => $p->is_public, 'active' => $p->is_active,
                'limits' => (object) ($limits[$p->id] ?? collect())->pluck('value', 'key')->all(),
                'use' => $use[$p->id] ?? ['accounts' => 0, 'storage_mb' => 0, 'paid' => 0, 'near' => (object) [], 'full' => (object) [], 'ai_usd' => 0.0, 'storage_usd' => null],
            ])->all(),
            'keys' => $this->catalog->keys(),
            'notice_days' => self::NOTICE_DAYS,
            'student_margin' => (int) $this->db()->table('plan_config')->value('student_margin'),
        ];
    }

    public function margin(int $percent, string $adminId): void
    {
        $this->db()->transaction(function () use ($percent, $adminId): void {
            $was = (int) $this->db()->table('plan_config')->lockForUpdate()->value('student_margin');
            if ($was === $percent) {
                return;
            }
            $this->db()->table('plan_config')->update(['student_margin' => $percent]);
            $this->db()->table('platform_audit_events')->insert(['platform_admin_id' => $adminId, 'action' => 'plans.student_margin_changed', 'changes_json' => json_encode(['from' => $was, 'to' => $percent], JSON_THROW_ON_ERROR), 'ip_address' => request()->ip()]);
        });
    }

    /** @param array{name: string, price_month: float, price_year: float|null, public: bool, active: bool, limits: array<string, int|null>} $data */
    public function save(?string $id, array $data): void
    {
        $this->db()->transaction(function () use ($id, $data): void {
            $row = ['name' => $data['name'], 'price_month' => $data['price_month'], 'price_year' => $data['price_year'], 'is_public' => $data['public'], 'is_active' => $data['active'], 'updated_at' => now()];
            if ($id === null) {
                $id = (string) Str::uuid();
                $this->db()->table('plans')->insert([...$row, 'id' => $id, 'code' => 'PLAN_'.Str::upper(Str::random(8)), 'audience' => 'INSTITUTION', 'position' => 1 + (int) $this->db()->table('plans')->max('position')]);
            } else {
                $this->db()->table('plans')->where('id', $id)->update($row) === 1 || abort(404);
                // Sus interesados lo ven con el nombre nuevo
                $this->db()->table('platform_leads')->where('plan_id', $id)->update(['plan' => $data['name']]);
            }
            $this->db()->table('plan_limits')->upsert(array_map(fn (string $key, ?int $value): array => ['plan_id' => $id, 'key' => $key, 'value' => $value], array_keys($data['limits']), $data['limits']), ['plan_id', 'key'], ['value']);
        });
    }

    /**
     * Los límites de hoy del plan regirán también para quienes ya lo tienen, desde esa fecha.
     * A quien pagó un periodo no se le cambia antes de que termine.
     *
     * @return int a cuántas instituciones
     */
    public function announce(string $id, string $on, string $note, string $adminId): int
    {
        return $this->db()->transaction(function () use ($id, $on, $note, $adminId): int {
            $limits = $this->limits($id);
            $told = 0;
            foreach ($this->db()->table('tenant_subscriptions')->where('plan_id', $id)->lockForUpdate()->get() as $s) {
                if (self::same($this->complete($s->limits_json), $limits)) {
                    continue;
                }
                $from = $s->is_trial || $s->ends_on === null ? $on : max($on, date('Y-m-d', (int) strtotime("{$s->ends_on} +1 day")));
                $this->db()->table('tenant_subscriptions')->where('tenant_id', $s->tenant_id)->update(['next_limits_json' => json_encode($limits, JSON_THROW_ON_ERROR), 'next_limits_on' => $from, 'next_limits_note' => $note]);
                ClientPlans::audit($s->tenant_id, $adminId, 'institution.plan_change_announced', ['on' => $from]);
                $told++;
            }

            return $told === 0 ? throw ValidationException::withMessages(['on' => 'Ninguna institución con este plan tiene límites distintos: no hay nada que anunciar.']) : $told;
        });
    }

    /** @return array<string, int|null> la foto de un contrato, comparable con un plan de hoy */
    public function complete(string $photo): array
    {
        /** @var array<string, int|null> $limits */
        $limits = json_decode($photo, true, flags: JSON_THROW_ON_ERROR);

        return $this->catalog->complete($limits);
    }

    /** @return array<string, int|null> */
    public function limits(string $id): array
    {
        /** @var array<string, int|null> */
        return $this->db()->table('plan_limits')->where('plan_id', $id)->pluck('value', 'key')->all() ?: abort(404);
    }

    /**
     * Los publicados, como los muestra la página de precios: el nombre, el precio y una línea por cada cosa que traen.
     *
     * @return list<array{title: string, price: string, yearly: string|null, text: string, featured: bool}>
     */
    public function offered(): array
    {
        /** @var list<array{name: string, price_month: float|int, price_year: float|int|null, trial_days: int|null, limits: array<string, int|null>}> $plans */
        $plans = json_decode((string) $this->db()->scalar("select app.offered_plans('INSTITUTION')"), true);
        $soles = fn (float|int $n): string => 'S/ '.rtrim(rtrim(number_format((float) $n, 2), '0'), '.');

        return array_map(fn (array $p): array => [
            'title' => $p['name'],
            'price' => $p['trial_days'] !== null ? "Gratis {$p['trial_days']} días" : $soles($p['price_month']).' al mes',
            'yearly' => $p['price_year'] === null ? null : $soles($p['price_year']).' al año',
            'text' => implode("\n", $this->catalog->lines($p['limits'], once: $p['trial_days'] !== null)), 'featured' => false,
        ], $plans);
    }

    /**
     * @param  array<string, int|null>  $a
     * @param  array<string, int|null>  $b
     */
    private static function same(array $a, array $b): bool
    {
        ksort($a);
        ksort($b);

        return $a === $b;
    }

    /**
     * Por plan: cuentas, espacio, cuánto cuestan, cuántas de prueba pasaron a pagar y cuántas llegan al 80 y al 100 % de cada límite.
     *
     * @return array<string, array<string, mixed>>
     */
    private function use(): array
    {
        $found = [];
        $rows = $this->db()->select("select s.plan_id, k.key, app.plan_cap(s.tenant_id, k.key) as cap, app.plan_used(s.tenant_id, k.key) as used
            from tenant_subscriptions s cross join unnest(array['STUDENTS','TEACHERS','COURSES','QUESTIONS','STORAGE_MB','STUDENT_FILES_MB','EXAM_AT_ONCE']) as k(key) where app.plan_state(s.tenant_id) <> 'ENDED'");
        $paid = $this->db()->table('tenant_payments')->whereNull('voided_at')->whereRaw("(before_json ->> 'is_trial')::boolean")->selectRaw("before_json ->> 'plan_id' as plan, count(distinct tenant_id) as n")->groupByRaw('1')->pluck('n', 'plan');
        $ai = $this->db()->table('ai_usage as u')->join('ai_jobs as j', fn ($on) => $on->on('j.tenant_id', '=', 'u.tenant_id')->on('j.id', '=', 'u.job_id'))->where('j.own_key', false)->join('tenant_subscriptions as s', 's.tenant_id', '=', 'u.tenant_id')->whereRaw("u.created_at >= date_trunc('month', now() at time zone 'America/Lima') at time zone 'America/Lima'")->groupBy('s.plan_id')->selectRaw('s.plan_id, sum(u.cost_usd) as usd')->pluck('usd', 'plan_id');
        foreach ($rows as $r) {
            $use = $found[$r->plan_id] ?? ['accounts' => 0, 'storage_mb' => 0, 'paid' => (int) ($paid[$r->plan_id] ?? 0), 'near' => [], 'full' => [], 'ai_usd' => (float) ($ai[$r->plan_id] ?? 0), 'storage_usd' => null];
            if ($r->key === 'STORAGE_MB') {
                $use['accounts']++;
                $use['storage_mb'] += $r->used;
            } elseif ($r->key === 'STUDENT_FILES_MB') {
                // No cuenta en ningún plan, pero también se paga
                $use['storage_mb'] += $r->used;
            }
            if ($r->cap !== null && $r->cap > 0 && $r->used * 100 >= $r->cap * 80) {
                $level = $r->used >= $r->cap ? 'full' : 'near';
                $use[$level][$r->key] = ($use[$level][$r->key] ?? 0) + 1;
            }
            $found[$r->plan_id] = $use;
        }
        foreach ($paid as $plan => $n) {
            $found[$plan] ??= ['accounts' => 0, 'storage_mb' => 0, 'paid' => (int) $n, 'near' => [], 'full' => [], 'ai_usd' => (float) ($ai[$plan] ?? 0), 'storage_usd' => null];
        }

        // Lo que se guarda es de hoy; lo de la IA, de este mes
        $gb = $this->db()->table('ai_credit_config')->value('storage_gb_usd');

        return array_map(fn (array $u): array => [...$u, 'ai_usd' => round($u['ai_usd'], 2), 'storage_usd' => $gb === null ? null : round((float) $gb * $u['storage_mb'] / 1024, 2), 'near' => (object) $u['near'], 'full' => (object) $u['full']], $found);
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
