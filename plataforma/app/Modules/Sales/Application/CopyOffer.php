<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Courses\Domain\Events\CourseCopied;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use stdClass;

/** El precio de un curso que empieza desde otro. No sale al catálogo hasta que quien vende lo decida. */
final readonly class CopyOffer
{
    public function __construct(private TenantContext $context, private CourseSeats $seats) {}

    public function handle(CourseCopied $event): void
    {
        $this->context->elevate(function () use ($event): void {
            $row = DB::table('course_offers')->where('course_id', $event->from)->first();
            if ($row === null) {
                return;
            }
            DB::table('course_offers')->insert([...(array) $row, 'course_id' => $event->to, 'listed' => false]);
            $parts = DB::table('course_offer_parts')->where('course_id', $event->from)->get()->map(fn (stdClass $p): array => [...(array) $p, 'course_id' => $event->to])->all();
            DB::table('course_offer_parts')->insert($parts);
            // Los módulos de la copia son otros: se emparejan por su lugar
            $to = array_column($this->seats->modules($event->to)['draft'], 'id');
            foreach (array_column($this->seats->modules($event->from)['draft'], 'id') as $i => $section) {
                $part = DB::table('course_offer_modules')->where('course_id', $event->from)->where('section_id', $section)->first(['part', 'is_free']);
                $part === null || ! isset($to[$i]) || DB::table('course_offer_modules')->insert(['tenant_id' => $row->tenant_id, 'course_id' => $event->to, 'section_id' => $to[$i], 'part' => $part->part, 'is_free' => $part->is_free]);
            }
        });
    }
}
