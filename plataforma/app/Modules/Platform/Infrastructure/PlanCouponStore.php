<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use App\Modules\Billing\Application\Contracts\PlanCoupons;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Cupones para instituciones que contratan NexoSkill. Cada una usa un cupón una vez; anular el pago devuelve el uso. */
final readonly class PlanCouponStore implements PlanCoupons
{
    private const string ZONE = 'America/Lima';

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        $today = self::today();

        return array_values($this->db()->table('platform_coupons as c')->orderByDesc('c.created_at')->orderBy('c.code')
            ->get(['c.*', $this->db()->raw('(select count(*) from tenant_payments p where p.coupon_id = c.id and p.voided_at is null) as used')])
            ->map(fn (stdClass $c): array => [
                'id' => $c->id, 'code' => $c->code, 'percent' => $c->percent_off, 'max_uses' => $c->max_uses, 'used' => (int) $c->used, 'starts_on' => $c->starts_on, 'ends_on' => $c->ends_on, 'active' => $c->is_active,
                'state' => match (true) {
                    ! $c->is_active => 'OFF', $c->ends_on < $today => 'EXPIRED', $c->used >= $c->max_uses => 'USED_UP', $c->starts_on > $today => 'WAITING', default => 'LIVE'
                },
            ])->all());
    }

    /** @param array{code: string, percent_off: int, max_uses: int, starts_on: string, ends_on: string, is_active: bool} $coupon */
    public function save(?string $id, array $coupon): void
    {
        if ($id === null) {
            $this->db()->table('platform_coupons')->insert($coupon);
        } else {
            $this->db()->table('platform_coupons')->where('id', $id)->exists() || abort(404);
            $this->db()->table('platform_coupons')->where('id', $id)->update($coupon);
        }
    }

    /** Dentro de una transacción espera su turno: dos pagos a la vez no pasan juntos del último uso. */
    public function usable(string $code, string $tenantId): array
    {
        $today = self::today();
        $coupon = $this->db()->table('platform_coupons')->where('code', mb_strtoupper(trim($code)))->lockForUpdate()->first();
        $uses = $this->db()->table('tenant_payments')->where('coupon_id', $coupon?->id)->whereNull('voided_at');
        $problem = match (true) {
            $coupon === null || ! $coupon->is_active => 'Ese cupón no existe.',
            $coupon->starts_on > $today => 'Ese cupón todavía no empieza.',
            $coupon->ends_on < $today => 'Ese cupón ya venció.',
            $uses->clone()->where('tenant_id', $tenantId)->exists() => 'Esta institución ya usó ese cupón.',
            $uses->count() >= $coupon->max_uses => 'Ese cupón ya se agotó.',
            default => null,
        };
        if ($coupon === null || $problem !== null) {
            throw ValidationException::withMessages(['coupon' => $problem]);
        }

        return ['id' => $coupon->id, 'code' => $coupon->code, 'percent' => $coupon->percent_off];
    }

    private static function today(): string
    {
        return now(self::ZONE)->toDateString();
    }

    private function db(): Connection
    {
        return DB::connection('pgsql_platform');
    }
}
