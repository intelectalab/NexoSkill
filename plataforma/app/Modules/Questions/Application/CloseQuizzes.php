<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Entrega los cuestionarios a los que se les acabó el tiempo, aunque el alumno haya apagado su equipo. */
final class CloseQuizzes implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 50;

    public int $tries = 1;

    /** Si un trabajador muere a la mitad, el siguiente no espera más que esto. */
    public int $uniqueFor = 60;

    public function handle(TenantContext $context, RunQuiz $quiz): void
    {
        /** @var list<object{tenant_id: string, id: string}> $due */
        $due = DB::select('select tenant_id, id from app.quizzes_due(200)');
        $until = now()->addSeconds(40);

        foreach ($due as $attempt) {
            if (now()->gte($until)) {
                return;
            }
            try {
                $context->runForTenant($attempt->tenant_id, fn () => $quiz->finishLate($attempt->id));
            } catch (Throwable $e) {
                // Uno que falla no detiene a los demás
                report($e);
            }
        }
    }
}
