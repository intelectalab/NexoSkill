<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use Illuminate\Database\Connection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Los créditos de IA que se venden, los pagos por confirmar y lo que la IA cuesta de verdad. */
final class CreditStore
{
    /** Un regalo no dura para siempre. */
    private const int GIFT_DAYS = 90;

    private const string TODAY = "date_trunc('day', now() at time zone 'America/Lima') at time zone 'America/Lima'";

    private const string MONTH = "date_trunc('month', now() at time zone 'America/Lima') at time zone 'America/Lima'";

    /** @return array<string, mixed> */
    public function all(): array
    {
        $config = $this->db()->table('ai_credit_config')->first() ?? abort(500);
        $spent = $this->db()->table('ai_usage as u')->join('ai_jobs as j', fn ($on) => $on->on('j.tenant_id', '=', 'u.tenant_id')->on('j.id', '=', 'u.job_id'))
            // Lo que una institución paga con su propia cuenta no le cuesta a la plataforma
            ->where('j.own_key', false);

        return [
            'ready' => config()->string('services.ai.key') !== '',
            'packs' => $this->db()->table('ai_credit_packs')->where('is_active', true)->orderBy('credits')->get(['id', 'credits', 'price', 'valid_months'])->map(fn (stdClass $p): array => [...(array) $p, 'price' => (float) $p->price])->all(),
            'tariffs' => (object) $this->db()->table('ai_credit_tariffs')->pluck('credits', 'code')->all(),
            'config' => ['plan_valid_months' => $config->plan_valid_months, 'daily_usd' => (float) $config->daily_usd, 'daily_free_usd' => (float) $config->daily_free_usd, 'storage_gb_usd' => $config->storage_gb_usd === null ? null : (float) $config->storage_gb_usd],
            'today_usd' => round((float) $spent->clone()->whereRaw('u.created_at >= '.self::TODAY)->sum('u.cost_usd'), 2),
            'today_free_usd' => round((float) $spent->clone()->whereRaw('u.created_at >= '.self::TODAY)->where('j.is_free', true)->sum('u.cost_usd'), 2),
            'month_usd' => round((float) $spent->clone()->whereRaw('u.created_at >= '.self::MONTH)->sum('u.cost_usd'), 2),
            'month_credits' => (int) $this->db()->table('ai_jobs')->where('own_key', false)->whereRaw('created_at >= '.self::MONTH)->sum('charged'),
            'purchases_total' => $this->db()->table('ai_credit_purchases')->count(),
            'purchases' => $this->db()->table('ai_credit_purchases as p')->join('tenants as t', 't.id', '=', 'p.tenant_id')
                ->leftJoin('ai_credit_lots as l', fn ($on) => $on->on('l.tenant_id', '=', 'p.tenant_id')->on('l.purchase_id', '=', 'p.id'))
                ->orderByRaw("p.status <> 'PENDING'")->orderByDesc('p.created_at')->limit(300)
                ->get(['p.id', 't.name as client', 'p.credits', 'p.amount', 'p.status', 'p.method', 'p.reference', 'p.note', 'p.created_at', 'p.paid_at', 'l.remaining'])->map(fn (stdClass $p): array => [...(array) $p, 'amount' => (float) $p->amount])->all(),
            'clients' => $this->db()->select('select t.id, t.name, coalesce((select sum(l.remaining) from ai_credit_lots l where l.tenant_id = t.id and l.expires_at > now()), 0)::int as balance,
                coalesce((select sum(j.charged) from ai_jobs j where j.tenant_id = t.id and not j.own_key and j.created_at >= '.self::MONTH.'), 0)::int as used,
                coalesce((select sum(u.cost_usd) from ai_usage u join ai_jobs j on j.tenant_id = u.tenant_id and j.id = u.job_id where not j.own_key and u.tenant_id = t.id and u.created_at >= '.self::MONTH.'), 0)::float as usd from tenants t order by t.name'),
        ];
    }

    /**
     * Lo que cuestan, para la página de precios. Null: el servidor no tiene IA y no se promete.
     *
     * @return array{packs: list<array{credits: int, price: float, valid_months: int}>, tariffs: array<string, int>}|null
     */
    public function offered(): ?array
    {
        if (config()->string('services.ai.key') === '') {
            return null;
        }
        $packs = $this->db()->table('ai_credit_packs')->where('is_active', true)->orderBy('credits')->get(['credits', 'price', 'valid_months'])
            ->map(fn (stdClass $p): array => ['credits' => (int) $p->credits, 'price' => (float) $p->price, 'valid_months' => (int) $p->valid_months])->all();
        /** @var array<string, int> $tariffs */
        $tariffs = $this->db()->table('ai_credit_tariffs')->pluck('credits', 'code')->all();

        return ['packs' => array_values($packs), 'tariffs' => $tariffs];
    }

    /**
     * Rige para lo que se pida desde ahora: lo ya vendido y lo ya apartado llevan su copia.
     *
     * @param  array{packs: list<array{id: string|null, credits: int, price: float, valid_months: int}>, tariffs: array<string, int>, config: array{plan_valid_months: int, daily_usd: float, daily_free_usd: float, storage_gb_usd: float|null}}  $data
     */
    public function save(array $data): void
    {
        $this->db()->transaction(function () use ($data): void {
            $keep = array_values(array_filter(array_column($data['packs'], 'id')));
            $this->db()->table('ai_credit_packs')->whereNotIn('id', $keep)->update(['is_active' => false]);
            foreach ($data['packs'] as $pack) {
                $row = ['credits' => $pack['credits'], 'price' => $pack['price'], 'valid_months' => $pack['valid_months'], 'is_active' => true];
                $pack['id'] === null ? $this->db()->table('ai_credit_packs')->insert([...$row, 'id' => (string) Str::uuid()]) : $this->db()->table('ai_credit_packs')->where('id', $pack['id'])->update($row);
            }
            foreach ($data['tariffs'] as $code => $credits) {
                $this->db()->table('ai_credit_tariffs')->where('code', $code)->update(['credits' => $credits]);
            }
            $this->db()->table('ai_credit_config')->update($data['config']);
        });
    }

    public function confirm(string $purchase, string $method, string $reference, string $adminId): void
    {
        $p = $this->purchase($purchase);
        try {
            $this->db()->transaction(function () use ($p, $method, $reference, $adminId): void {
                $was = $this->db()->table('ai_credit_purchases')->where('id', $p->id)->lockForUpdate()->value('status');
                in_array($was, ['PENDING', 'PAID'], true) || throw ValidationException::withMessages(['reference' => 'Ese pedido ya se cerró.']);
                $this->db()->scalar('select app.ai_deliver(?, ?, ?, ?)', [$p->id, $method, $reference, $adminId]);
                $was === 'PENDING' && ClientPlans::audit($p->tenant_id, $adminId, 'institution.credits_paid', ['count' => $p->credits, 'amount' => (float) $p->amount]);
            });
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['reference' => 'Ese número de operación ya está registrado.']);
        }
    }

    public function reject(string $purchase, string $note, string $adminId): void
    {
        $p = $this->purchase($purchase);
        $this->db()->table('ai_credit_purchases')->where('id', $p->id)->where('status', 'PENDING')->update(['status' => 'REJECTED', 'note' => $note, 'closed_by' => $adminId]) === 1
            || throw ValidationException::withMessages(['note' => 'Ese pedido ya se cerró.']);
        ClientPlans::audit($p->tenant_id, $adminId, 'institution.credits_rejected', ['reason' => $note]);
    }

    /** Retira lo que quede sin usar. La plata se devuelve por fuera, como se cobró. */
    public function refund(string $purchase, string $note, string $adminId): void
    {
        $p = $this->purchase($purchase);
        $this->db()->transaction(function () use ($p, $note, $adminId): void {
            $this->db()->table('ai_credit_purchases')->where('id', $p->id)->where('status', 'PAID')->lockForUpdate()->exists() || throw ValidationException::withMessages(['note' => 'Solo se devuelve una compra pagada.']);
            $back = (int) $this->db()->scalar('select app.ai_refund(?, ?, ?)', [$p->id, $note, $adminId]);
            ClientPlans::audit($p->tenant_id, $adminId, 'institution.credits_refunded', ['count' => $back, 'reason' => $note]);
        });
    }

    public function gift(string $tenant, int $credits, string $reason, string $adminId): void
    {
        $this->db()->table('tenants')->where('id', $tenant)->exists() || abort(404);
        $this->db()->transaction(function () use ($tenant, $credits, $reason, $adminId): void {
            $this->db()->table('ai_credit_lots')->insert(['tenant_id' => $tenant, 'source' => 'GIFT', 'credits' => $credits, 'remaining' => $credits, 'reason' => $reason, 'expires_at' => now()->addDays(self::GIFT_DAYS)]);
            ClientPlans::audit($tenant, $adminId, 'institution.credits_gifted', ['count' => $credits, 'reason' => $reason]);
        });
    }

    private function purchase(string $id): stdClass
    {
        return $this->db()->table('ai_credit_purchases')->where('id', $id)->first() ?? abort(404);
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
