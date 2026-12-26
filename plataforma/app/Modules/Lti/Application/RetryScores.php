<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

/** Cada minuto, las que no se pudieron enviar y ya les toca otra vez. */
final class RetryScores implements ShouldQueue
{
    use Queueable;

    public function handle(): void
    {
        /** @var list<object{tenant_id: string, course_id: string, user_id: string}> $waiting */
        $waiting = DB::select('select tenant_id, course_id, user_id from app.lti_waiting(300)');
        foreach ($waiting as $w) {
            SendScoresJob::dispatch($w->tenant_id, $w->course_id, $w->user_id);
        }
    }
}
