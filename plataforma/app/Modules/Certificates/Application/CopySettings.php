<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Courses\Domain\Events\CourseCopied;
use Illuminate\Support\Facades\DB;

/** El certificado de un curso que empieza desde otro queda preparado igual. */
final readonly class CopySettings
{
    public function handle(CourseCopied $event): void
    {
        $row = DB::table('certificate_settings')->where('course_id', $event->from)->first();
        $row === null || DB::table('certificate_settings')->insert([...(array) $row, 'course_id' => $event->to]);
    }
}
