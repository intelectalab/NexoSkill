<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Domain\CreditProblem;
use App\Modules\Ai\Domain\Events\CreditNews;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use stdClass;
use Throwable;

/** Devuelve lo que quedó apartado sin terminar. Una vez al día, además, entrega lo del plan, avisa lo que vence y revisa que el libro cuadre. */
final class TendCredits implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    /** Más de lo que dura un pedido. */
    private const int FORGOTTEN_MINUTES = 15;

    private const int KEEP_DAYS = 30;

    public int $timeout = 280;

    public int $tries = 1;

    public int $uniqueFor = 280;

    public function __construct(public readonly bool $daily = false) {}

    public function uniqueId(): string
    {
        return $this->daily ? 'daily' : 'often';
    }

    public function handle(TenantContext $context, Credits $credits): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(function () use ($credits, $tenant): void {
                    foreach (DB::table('ai_jobs')->where('status', 'RESERVED')->where('created_at', '<', now()->subMinutes(self::FORGOTTEN_MINUTES))->pluck('id') as $job) {
                        $credits->settle((string) $job, [], null, WriteQuestions::FAILED);
                        ReadExam::disk()->delete(ReadExam::path($tenant->id, (string) $job));
                    }
                    $this->daily && $this->daily($tenant->id);
                }));
            } catch (Throwable $e) {
                // Una institución que falla no detiene a las demás
                report($e);
            }
        }
    }

    private function daily(string $tenant): void
    {
        DB::scalar('select app.ai_grant()');
        DB::table('ai_course_drafts')->where('created_at', '<', now()->subDays(self::KEEP_DAYS))->delete();
        // Lo que no se guardó en el banco no se conserva
        DB::table('ai_jobs')->where('created_at', '<', now()->subDays(self::KEEP_DAYS))->whereNotNull('result_json')->update(['result_json' => null]);

        /** @var stdClass $soon */
        $soon = DB::table('ai_credit_lots')->where('source', '<>', 'PLAN')->where('remaining', '>', 0)->whereBetween('expires_at', [now(), now()->addDays(7)])->first([DB::raw('coalesce(sum(remaining), 0)::int as n'), DB::raw('min(expires_at) as at')]);
        if ($soon->n > 0) {
            event(new CreditNews(($soon->n === 1 ? 'Vence ' : 'Vencen ').CreditProblem::credits($soon->n).' de IA', 'En los próximos 7 días. Se usan primero.', 'ai-ends:'.substr((string) $soon->at, 0, 10)));
        }

        $wrong = DB::select('select l.id from ai_credit_lots l left join ai_credit_entries e on e.lot_id = l.id group by l.id having l.remaining <> l.credits + coalesce(sum(e.delta), 0)');
        $wrong === [] || report(new RuntimeException("Créditos de IA que no cuadran en la institución $tenant: lotes ".implode(', ', array_column($wrong, 'id'))));
    }
}
