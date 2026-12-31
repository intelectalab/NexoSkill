<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/** Quién pagó el sitio de una persona en un curso: ella misma, con su plan por mes o suelto, o la empresa donde trabaja. */
final readonly class Coverage
{
    public const string COVERED = 'El curso ya quedó pagado de otra forma.';

    public function __construct(private CourseSeats $seats, private TenantContext $context) {}

    /** Un solo turno para todo lo que da o quita sitios por una venta: dos a la vez no se pisan ni se llevan el mismo número. */
    public function lock(): void
    {
        DB::select('select pg_advisory_xact_lock(hashtext(?))', ["sales{$this->context->tenantId()}"]);
    }

    /**
     * Las cuotas que la institución les puso al matricularlos a mano, sin nada pagado, avisado ni en cobro, ya no se deben.
     *
     * @param  list<string>  $studentIds
     * @return list<string> a quiénes se les quitaron: su sitio en el curso venía de ahí
     */
    public function forgive(string $courseId, array $studentIds, string $reason): array
    {
        $owed = DB::table('sales_orders as o')->whereIn('o.student_id', $studentIds)->where('o.by_hand', true)->whereNull('o.bundle_id')->where('o.status', 'PENDING')
            ->whereExists(fn (Builder $q) => $q->from('sales_order_items as i')->whereColumn('i.order_id', 'o.id')->where('i.course_id', $courseId))
            ->whereNotExists(fn (Builder $q) => $q->from('sales_orders as p')->where(fn (Builder $w) => $w->whereColumn('p.id', 'o.id')->orWhereColumn('p.plan_id', 'o.plan_id'))
                ->where(fn (Builder $w) => $w->whereIn('p.status', ['REVIEW', 'PAID'])->orWhereExists(fn (Builder $c) => $c->from('online_payments as c')->whereColumn('c.order_id', 'p.id')->where('c.status', 'SENT'))))
            ->pluck('o.student_id', 'o.id');
        DB::table('sales_orders')->whereIn('id', $owed->keys()->all())->update(['status' => 'CANCELLED', 'closed_at' => now(), 'reason' => $reason]);

        return array_values(array_unique(array_map(strval(...), $owed->all())));
    }

    /**
     * Se anuló la venta por la que entró. Si otra venta vigente cubre el mismo curso, se queda y pasa a depender de esa;
     * si no, sale. Quien llama ya cerró la primera.
     */
    public function release(string $courseId, string $studentId): void
    {
        $own = DB::table('sales_order_items as i')->join('sales_orders as o', 'o.id', '=', 'i.order_id')->where('o.student_id', $studentId)->where('o.status', 'PAID')->where('i.course_id', $courseId)->value('i.id');
        if ($own !== null) {
            DB::table('sales_order_items')->where('id', $own)->update(['enrolled' => true]);

            return;
        }

        $deal = DB::table('sales_company_seats as s')->join('sales_company_deals as d', 'd.id', '=', 's.deal_id')->where('s.student_id', $studentId)->where('d.status', '<>', 'ANNULLED')->where('s.course_id', $courseId)->value('d.id');
        if ($deal !== null) {
            DB::table('sales_company_seats')->where('deal_id', $deal)->where('course_id', $courseId)->where('student_id', $studentId)->update(['enrolled' => true]);

            return;
        }

        $chosen = DB::table('sales_subscription_courses as c')->join('sales_subscriptions as s', 's.id', '=', 'c.subscription_id')->where('s.student_id', $studentId)->where('s.status', 'ACTIVE')->whereNull('c.replaced_on')->where('c.course_id', $courseId)->value('c.id');
        if ($chosen !== null) {
            DB::table('sales_subscription_courses')->where('id', $chosen)->update(['enrolled' => true]);

            return;
        }

        $this->seats->remove($courseId, $studentId);
    }
}
