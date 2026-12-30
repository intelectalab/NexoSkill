<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Courses\Domain\Events\CourseCopied;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Los certificados de un curso que empieza desde otro quedan preparados igual: con sus plantillas propias y a la vista en los mismos lugares. */
final readonly class CopySettings
{
    public function __construct(private Issuer $issuer) {}

    public function handle(CourseCopied $event): void
    {
        $templates = [];
        foreach (DB::table('certificate_templates')->where('course_id', $event->from)->orderBy('created_at')->get() as $t) {
            $templates[$t->id] = (string) Str::uuid7();
            DB::table('certificate_templates')->insert([...(array) $t, 'id' => $templates[$t->id], 'course_id' => $event->to]);
        }
        foreach (DB::table('certificate_settings')->where('course_id', $event->from)->orderBy('position')->get() as $s) {
            $id = (string) Str::uuid7();
            // Las de la institución son las mismas para los dos. Su fecha se corre con las del curso: si ya pasó, queda apagado
            $on = $s->give_on === null ? null : Carbon::parse($s->give_on)->addDays($event->days)->toDateString();
            DB::table('certificate_settings')->insert([...(array) $s, 'give_on' => $on, 'dated_at' => null, 'is_enabled' => $s->is_enabled && ($on === null || $on >= $this->issuer->today()), 'id' => $id, 'course_id' => $event->to, 'template_id' => $templates[$s->template_id] ?? $s->template_id]);
            DB::table('course_resources')->where('course_id', $event->to)->where('type', 'CERTIFICATE')->whereRaw("content_json->>'certificate_id' = ?", [$s->id])
                ->update(['content_json' => json_encode(['certificate_id' => $id], JSON_THROW_ON_ERROR)]);
        }
    }
}
