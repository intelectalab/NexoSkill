<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/** Quién pagó el sitio de una persona en un curso: ella misma, con su plan por mes o suelto, o la empresa donde trabaja. */
final readonly class Coverage
{
    public function __construct(private CourseSeats $seats, private TenantContext $context) {}

    /** Un solo turno para todo lo que da o quita sitios por una venta: dos a la vez no se pisan ni se llevan el mismo número. */
    public function lock(): void
    {
        DB::select('select pg_advisory_xact_lock(hashtext(?))', ["sales{$this->context->tenantId()}"]);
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
