<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Domain\Events\CourseCopied;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/** El precio de un curso que empieza desde otro. No sale al catálogo hasta que quien vende lo decida. */
final readonly class CopyOffer
{
    public function __construct(private TenantContext $context) {}

    public function handle(CourseCopied $event): void
    {
        $this->context->elevate(function () use ($event): void {
            $row = DB::table('course_offers')->where('course_id', $event->from)->first();
            $row === null || DB::table('course_offers')->insert([...(array) $row, 'course_id' => $event->to, 'listed' => false, 'featured' => false]);
        });
    }
}
