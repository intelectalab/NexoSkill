<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseSales;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/** Lo que se le cuenta de la venta a quien arma o matricula. Nunca un monto. */
final readonly class CourseSale implements CourseSales
{
    public function __construct(private TenantContext $context, private Features $features, private ModuleOffers $modules) {}

    public function emptyParts(string $courseId): array
    {
        return $this->features->sells() ? $this->modules->emptyParts($courseId) : [];
    }

    public function keys(string $courseId): ?array
    {
        return $this->modules->keys($courseId);
    }

    public function adopt(string $courseId, string $sectionId): void
    {
        $this->modules->adopt($courseId, $sectionId);
    }

    public function keep(string $courseId): void
    {
        $this->modules->keep($courseId);
    }

    public function assign(string $courseId, string $sectionId, int $part, bool $free): void
    {
        $this->modules->assign($courseId, $sectionId, $part, $free);
    }

    public function inParts(array $courseIds): array
    {
        if ($courseIds === [] || ! $this->features->sells()) {
            return [];
        }
        $modules = $this->features->mayPause();
        $sold = [];
        foreach ($this->context->elevate(fn (): array => DB::table('course_offers')->whereIn('course_id', $courseIds)->where('listed', true)->whereNotNull('price')->get(['course_id', 'mode', 'max_parts'])->all()) as $offer) {
            if ($offer->mode === 'MODULES' && $modules) {
                $sold[(string) $offer->course_id] = 'MODULES';
            } elseif ($offer->max_parts > 1) {
                $sold[(string) $offer->course_id] = 'PARTS';
            }
        }

        return $sold;
    }

    public function withoutOrder(string $courseId, array $studentIds): ?array
    {
        return $this->features->sells() ? $this->without([$courseId => $studentIds])[$courseId] ?? null : null;
    }

    /**
     * @param  array<string, list<string>>  $people  por curso, quienes están en él
     * @return array<string, list<string>> solo los cursos que están a la venta
     */
    public function without(array $people): array
    {
        return $this->context->elevate(function () use ($people): array {
            /** @var list<string> $courses */
            $courses = DB::table('course_offers')->whereIn('course_id', array_keys($people))->where('listed', true)->whereNotNull('price')->pluck('course_id')->all();
            $bought = [];
            foreach ([
                DB::table('sales_orders as o')->join('sales_order_items as i', 'i.order_id', '=', 'o.id')->whereIn('i.course_id', $courses)->whereIn('o.status', ['PENDING', 'REVIEW', 'PAID'])->distinct()->get(['i.course_id', 'o.student_id']),
                DB::table('sales_company_seats as s')->join('sales_company_deals as d', 'd.id', '=', 's.deal_id')->whereIn('s.course_id', $courses)->where('d.status', '<>', 'ANNULLED')->distinct()->get(['s.course_id', 's.student_id']),
                DB::table('sales_subscription_courses as c')->join('sales_subscriptions as s', 's.id', '=', 'c.subscription_id')->whereIn('c.course_id', $courses)->where('s.status', 'ACTIVE')->whereNull('c.replaced_on')->distinct()->get(['c.course_id', 's.student_id']),
            ] as $rows) {
                foreach ($rows as $row) {
                    $bought[(string) $row->course_id][(string) $row->student_id] = true;
                }
            }
            $without = [];
            foreach ($courses as $course) {
                $without[$course] = array_values(array_filter($people[$course], fn (string $id): bool => ! isset($bought[$course][$id])));
            }

            return $without;
        });
    }
}
