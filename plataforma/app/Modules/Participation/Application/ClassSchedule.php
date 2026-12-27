<?php

declare(strict_types=1);

namespace App\Modules\Participation\Application;

use App\Modules\Participation\Application\Contracts\LiveClasses;
use Illuminate\Support\Facades\DB;
use stdClass;

final readonly class ClassSchedule implements LiveClasses
{
    public function of(array $courseIds): array
    {
        return array_values(DB::table('class_sessions')->whereIn('course_id', $courseIds)->orderBy('starts_at')->get(['course_id', 'activity_id', 'starts_at', 'duration_minutes', 'status', 'recording_url'])
            ->map(fn (stdClass $c): array => ['course_id' => $c->course_id, 'item_id' => $c->activity_id, 'starts_at' => $c->starts_at, 'minutes' => $c->duration_minutes, 'cancelled' => $c->status === 'CANCELLED', 'recorded' => $c->recording_url !== null])->all());
    }

    public function joined(string $itemId): array
    {
        /** @var array<string, string> */
        return DB::table('class_session_joins as j')->join('class_sessions as c', 'c.id', '=', 'j.class_session_id')->where('c.activity_id', $itemId)->pluck('j.first_joined_at', 'j.user_id')->all();
    }
}
