<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\SeatHolds;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Lo que queda en espera por una cuota vencida, según lo que eligió la institución. Se mira en el momento:
 * al confirmarse el pago, se abre. Un pago ya avisado no se cuenta como deuda.
 */
final readonly class OverduePayments implements SeatHolds
{
    /** Días que se esperan después del vencimiento. */
    public const int GRACE = 3;

    public function __construct(private TenantContext $context, private Features $features, private Calendar $calendar, private MonthlyFees $monthly, private CourseDirectory $courses) {}

    public function sold(array $courseIds): array
    {
        /** @var list<string> */
        return $courseIds === [] || ! $this->features->sells() ? [] : DB::table('course_offers')->whereIn('course_id', $courseIds)->where('listed', true)->pluck('course_id')->all();
    }

    public function of(string $studentId): array
    {
        return $this->context->elevate(function () use ($studentId): array {
            if ($this->monthly->pauses($studentId)) {
                return array_fill_keys(array_map(strval(...), array_keys($this->courses->attended($studentId))), self::MONTH);
            }
            $policy = DB::table('sales_settings')->value('overdue');
            if (! in_array($policy, ['KEEP_DONE', 'CLOSE_COURSE'], true) || ! $this->features->mayPause()) {
                return [];
            }
            $late = DB::table('sales_orders')->where('student_id', $studentId)->where('status', 'PENDING')
                // Por módulos, lo que espera es el módulo sin pagar: no las dos reglas a la vez
                ->where('kind', 'NORMAL')->where('due_on', '<', $this->calendar->today(-self::GRACE))->select('plan_id');
            // Solo los cursos a los que entró con esa compra
            $courses = DB::table('sales_orders as o')->join('sales_order_items as i', 'i.order_id', '=', 'o.id')->where('o.student_id', $studentId)->whereIn('o.plan_id', $late)->where('i.enrolled', true)->whereNotNull('i.course_id')
                // Lo que ahora paga su empresa, o su plan por mes, no espera por su deuda
                ->whereNotExists(fn (Builder $q) => $q->from('sales_company_seats as s')->join('sales_company_deals as d', 'd.id', '=', 's.deal_id')->where('d.status', '<>', 'ANNULLED')->where('s.student_id', $studentId)->whereColumn('s.course_id', 'i.course_id'))
                ->whereNotExists(fn (Builder $q) => $q->from('sales_subscription_courses as c')->join('sales_subscriptions as s', 's.id', '=', 'c.subscription_id')->where('s.status', 'ACTIVE')->where('s.student_id', $studentId)->whereNull('c.replaced_on')->whereColumn('c.course_id', 'i.course_id'))
                ->pluck('i.course_id');

            /** @var list<string> $ids */
            $ids = $courses->all();

            return array_fill_keys($ids, $policy === 'CLOSE_COURSE' ? self::ALL : self::NEW);
        });
    }
}
