<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseSeats;
use Illuminate\Support\Facades\DB;

/** Quién pagó el sitio de una persona en un curso: ella misma, o la empresa donde trabaja. */
final readonly class Coverage
{
    public function __construct(private CourseSeats $seats) {}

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

        $this->seats->remove($courseId, $studentId);
    }
}
