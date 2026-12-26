<?php

declare(strict_types=1);

namespace App\Modules\Training\Application;

use App\Modules\Tenancy\Application\Contracts\Features;
use App\Modules\Training\Domain\Events\AreaBehind;
use App\Modules\Training\Domain\Events\TrainingDue;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Inscribe a quien entró después y avisa 7 días antes y el mismo día. Correr dos veces no avisa dos veces. */
final class RemindTraining implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 600;

    public int $tries = 1;

    public int $uniqueFor = 1200;

    public function handle(TenantContext $context, Assignments $assignments, Features $features): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(fn () => $features->trains() ? $this->remind($assignments) : null));
            } catch (Throwable $e) {
                // Una institución que falla no detiene a las demás
                report($e);
            }
        }
    }

    private function remind(Assignments $assignments): void
    {
        $assignments->sync();
        [$today, $week] = [$assignments->today(), $assignments->today(7)];
        $areas = DB::table('org_areas')->whereNotNull('responsible_user_id')->get(['id', 'name', 'responsible_user_id'])->keyBy('id');
        $areaOf = $assignments->areas();
        $all = $assignments->all();
        $standings = $assignments->standings($all);
        foreach ($all as $a) {
            $due = ['SOON' => [[], []], 'TODAY' => [[], []]];
            $behind = [];
            foreach ($standings[$a->id] as $one) {
                // Le falta, o lo tiene al día pero su vigencia se acaba
                $renewal = $one['valid_until'] !== null;
                if (($one['state'] === 'OK' && ! $renewal) || $one['due_on'] < $today || $one['due_on'] > $week) {
                    continue;
                }
                $why = $one['due_on'] === $today ? 'TODAY' : 'SOON';
                $due[$why][(int) $renewal][$one['user_id']] = $one['due_on'];
                if ($why === 'TODAY' && ! $renewal && $a->is_required && isset($areaOf[$one['user_id']])) {
                    $behind[$areaOf[$one['user_id']]] = ($behind[$areaOf[$one['user_id']]] ?? 0) + 1;
                }
            }
            foreach ($due as $why => $kinds) {
                foreach ($kinds as $renewal => $people) {
                    $people === [] || event(new TrainingDue($a->id, $a->course_id, $a->title, $people, $renewal === 1, $why));
                }
            }
            foreach ($behind as $areaId => $missing) {
                $area = $areas->get($areaId);
                $area === null || event(new AreaBehind($a->id, $areaId, $area->name, $area->responsible_user_id, $a->title, $missing, $today));
            }
        }
    }
}
