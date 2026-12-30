<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Sales\Domain\Money;
use App\Modules\Sales\Domain\Product;
use App\Modules\Sales\Domain\Terms;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Los cupones de descuento. Una orden anulada devuelve el uso. */
final readonly class Coupons
{
    public function __construct(private TenantContext $context, private Calendar $calendar, private AuditTrail $audit) {}

    /** @return list<array<string, mixed>> */
    public function all(): array
    {
        $used = $this->used();
        $courses = DB::table('sales_coupon_courses')->get(['coupon_id', 'course_id'])->groupBy('coupon_id');

        return array_values(DB::table('sales_coupons')->orderByDesc('created_at')->orderBy('code')->get()->map(fn (stdClass $c): array => [
            'id' => $c->id, 'code' => $c->code, 'percent' => $c->percent_off, 'courses' => $c->some_courses ? array_values(($courses->get($c->id) ?? collect())->pluck('course_id')->all()) : null, 'max_uses' => $c->max_uses, 'used' => $used[$c->id] ?? 0,
            'starts_on' => $c->starts_on, 'ends_on' => $c->ends_on, 'active' => $c->is_active, 'expired' => $c->ends_on < $this->calendar->today(),
        ])->all());
    }

    /**
     * @param  array{code: string, percent_off: int, max_uses: int, starts_on: string, ends_on: string, is_active: bool}  $coupon
     * @param  list<string>|null  $courseIds  null: vale para todo
     */
    public function save(?string $id, array $coupon, ?array $courseIds): void
    {
        if (DB::table('sales_coupons')->where('code', $coupon['code'])->when($id !== null, fn ($q) => $q->where('id', '<>', $id))->exists()) {
            throw ValidationException::withMessages(['code' => 'Ya existe un cupón con ese código.']);
        }
        $coupon['some_courses'] = $courseIds !== null;
        DB::transaction(function () use ($id, $coupon, $courseIds): void {
            if ($id === null) {
                DB::table('sales_coupons')->insert([...$coupon, 'id' => $new = (string) Str::uuid(), 'tenant_id' => $this->context->tenantId()]);
            } else {
                abort_if(DB::table('sales_coupons')->where('id', $id)->update($coupon) === 0, 404);
            }
            $key = $id ?? $new;
            DB::table('sales_coupon_courses')->where('coupon_id', $key)->delete();
            DB::table('sales_coupon_courses')->insert(array_map(fn (string $course): array => ['tenant_id' => $this->context->tenantId(), 'coupon_id' => $key, 'course_id' => $course], $courseIds ?? []));
            $this->audit->note('sale.coupon_saved', 'sale', $id ?? $new, ['name' => $coupon['code'], 'percent' => $coupon['percent_off']]);
        });
    }

    /**
     * El precio con el cupón aplicado. Para que dos compras a la vez no pasen el límite, quien llama ya cerró el paso.
     *
     * @throws ValidationException en el campo «coupon»
     */
    public function apply(Product $product, int $parts, string $code): Terms
    {
        // Por módulos cada pago tiene su monto; pagando todo junto, la institución puede dar un descuento
        $price = $product->plan !== null && $parts === 1 ? $product->plan->full() : $product->price;
        if ($code === '') {
            return new Terms($price, $parts);
        }
        $today = $this->calendar->today();
        $coupon = DB::table('sales_coupons')->where('code', mb_strtoupper($code))->first();
        $problem = match (true) {
            $coupon === null || ! $coupon->is_active => 'Ese cupón no existe.',
            $coupon->starts_on > $today => 'Ese cupón todavía no empieza.',
            $coupon->ends_on < $today => 'Ese cupón ya venció.',
            $coupon->some_courses && ($product->isBundle || ! DB::table('sales_coupon_courses')->where('coupon_id', $coupon->id)->where('course_id', $product->id)->exists()) => 'Ese cupón es para otro curso.',
            ($this->used($coupon->id)[$coupon->id] ?? 0) >= $coupon->max_uses => 'Ese cupón ya se agotó.',
            default => null,
        };
        if ($coupon === null || $problem !== null) {
            throw ValidationException::withMessages(['coupon' => $problem]);
        }
        $total = $product->plan !== null && $parts > 1 ? $product->plan->less($coupon->percent_off)->total() : $price - Money::percent($price, $coupon->percent_off);

        return new Terms($total, $parts, $price - $total, $coupon->id, $coupon->code, $coupon->percent_off);
    }

    /** @return array<string, int> una compra en cuotas cuenta una vez */
    private function used(?string $id = null): array
    {
        return DB::table('sales_orders')->whereNotNull('coupon_id')->when($id !== null, fn ($q) => $q->where('coupon_id', $id))->whereNotIn('status', ['CANCELLED', 'REFUNDED'])
            ->groupBy('coupon_id')->selectRaw('coupon_id, count(distinct coalesce(plan_id, id)) as uses')->pluck('uses', 'coupon_id')->map(fn (mixed $n): int => is_numeric($n) ? (int) $n : 0)->all();
    }
}
