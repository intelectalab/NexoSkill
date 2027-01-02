<?php

declare(strict_types=1);

namespace App\Modules\Billing\Application;

use App\Modules\Billing\Domain\Events\PlanNews;
use App\Modules\Billing\Domain\PlanKeys;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use stdClass;
use Throwable;

/** Avisa a la administración antes de que un límite o un vencimiento la sorprenda. Cada aviso llega una vez. */
final class WatchPlans implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    private const array MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

    public int $timeout = 600;

    public int $tries = 1;

    public int $uniqueFor = 1200;

    public function handle(TenantContext $context): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(function (): void {
                    $s = PlanReport::subscription();
                    if ($s !== null) {
                        $this->dates($s);
                        $s->state === 'ENDED' || $this->limits();
                    }
                }));
            } catch (Throwable $e) {
                // Una institución que falla no detiene a las demás
                report($e);
            }
        }
    }

    private function limits(): void
    {
        foreach (PlanKeys::COUNTED as $key => $name) {
            $cap = DB::scalar('select app.limit_of(?)', [$key]);
            // Con lugar para uno solo, estar lleno es lo normal
            if ($cap === null || (int) $cap < 2) {
                continue;
            }
            $cap = (int) $cap;
            $used = PlanReport::used($key);
            if ($key === 'EXAM_AT_ONCE') {
                self::exams($used, $cap);

                continue;
            }
            if ($key === 'STUDENTS') {
                self::students($used, $cap);

                continue;
            }
            $have = 'Tienes '.PlanKeys::amount($key, $used).' de '.PlanKeys::amount($key, $cap).($key === 'STORAGE_MB' ? ' de espacio' : ' '.mb_strtolower($name)).'.';
            if ($used >= $cap) {
                event(new PlanNews("Llegaste al límite de tu plan: $name", "$have No se pueden agregar más; lo que ya tienes sigue igual.", "plan-full:$key:$cap", 'WARNING'));
            } elseif ($used * 100 >= $cap * 80) {
                event(new PlanNews("Te acercas al límite de tu plan: $name", $have, "plan-near:$key:$cap"));
            }
        }
    }

    /** Nadie se queda sin rendir: el aviso sirve para prever el siguiente examen. */
    private static function exams(int $most, int $cap): void
    {
        if ($most * 100 < $cap * 80) {
            return;
        }
        $month = now('America/Lima')->format('Y-m');
        $have = "Este mes llegaron a rendir $most a la vez y tu plan trae $cap.";
        $most > $cap
            ? event(new PlanNews('Rindieron más a la vez de lo que trae tu plan', "$have Todos pudieron terminar. Si va a repetirse, repártelos en dos horarios o cambia de plan.", "plan-exam-over:$month:$cap", 'WARNING'))
            : event(new PlanNews('Te acercas a cuántos rinden a la vez en tu plan', "$have Si el próximo examen es más grande, repártelo en dos horarios o cambia de plan.", "plan-exam:$month:$cap"));
    }

    /** Cuentan los que entraron este mes, y el mes que viene se empieza de nuevo. Nadie se queda fuera; del margen no se habla hasta que se acaba. */
    private static function students(int $used, int $cap): void
    {
        if ($used * 100 < $cap * 80) {
            return;
        }
        $month = Carbon::parse((string) DB::scalar('select app.plan_today(app.tenant_id())'))->format('Y-m');
        $have = "Este mes entraron $used alumnos y tu plan trae $cap.";
        // Sin margen se llega aquí justo en el límite, sin haberlo pasado
        $stopped = $used >= (int) DB::scalar('select app.student_ceiling(app.tenant_id())');
        if ($used <= $cap && ! $stopped) {
            event(new PlanNews('Te acercas a los alumnos de tu plan', "$have Quien ya tiene su cuenta siempre entra. Para seguir agregando alumnos, conviene cambiar de plan.", "plan-students-near:$month:$cap"));

            return;
        }
        $used > $cap && event(new PlanNews('Entraron más alumnos de los que trae tu plan', "$have Todos siguen entrando. Te ofrecemos el plan que sigue, sin cobrarte lo que ya pasó.", "plan-students-over:$month:$cap", 'WARNING'));
        if ($stopped) {
            event(new PlanNews('Ya no se pueden crear más cuentas de alumnos', "$have Quien ya tiene su cuenta sigue entrando. Para agregar más, cambia de plan.", "plan-students-stop:$month:$cap", 'WARNING'));
        }
    }

    private function dates(stdClass $s): void
    {
        $on = $s->next_limits_on;
        if ($on !== null && $on > $s->today) {
            $now = [];
            foreach (PlanKeys::all() as $key) {
                $cap = DB::scalar('select app.limit_of(?)', [$key]);
                $now[$key] = $cap === null ? null : (int) $cap;
            }
            $what = implode("\n", PlanReport::changes($now, json_decode((string) $s->next_limits_json, true)));
            $soon = self::days($s->today, $on) <= 7;
            event(new PlanNews($soon ? 'En unos días cambia tu plan' : 'Tu plan va a cambiar', 'Desde el '.self::said($on).".\n$what\n{$s->next_limits_note}\nNada de lo que ya tienes se borra.", 'plan-change'.($soon ? '7' : '').":$on"));
        }
        if ($s->ends_on === null) {
            return;
        }
        $left = self::days($s->today, $s->ends_on);
        $day = self::said($s->ends_on);
        $stops = self::said(Carbon::parse($s->ends_on)->addDays($s->is_trial ? 1 : 16)->toDateString());
        if ($left >= 0) {
            foreach ($s->is_trial ? [1, 7] : [1, 7, 30] as $moment) {
                if ($left <= $moment) {
                    [$title, $body] = $s->is_trial
                        ? ['Tu prueba termina '.self::when($left, $day), "Elige un plan para seguir igual. Si no, desde el $stops solo podrán mirar y descargar."]
                        : ['Tu plan se renueva '.self::when($left, $day), "Plan {$s->plan_name}: S/ ".number_format((float) $s->price, 2).'. Si no se registra el pago, desde el '.$stops.' solo podrán mirar y descargar.'];
                    event(new PlanNews($title, $body, "plan-ends:{$s->ends_on}:$moment", $moment === 30 ? 'INFO' : 'WARNING'));
                    break;
                }
            }

            return;
        }
        $closes = self::said($s->closes_on);
        $gone = self::days($s->closes_on, $s->today);
        [$title, $body, $key] = match (true) {
            $s->state === 'LATE' => ['Tu pago está atrasado', "El plan venció el $day. Todo sigue funcionando hasta el ".self::said(Carbon::parse($s->ends_on)->addDays(15)->toDateString()).'; después solo se podrá mirar y descargar.', 'late'],
            $s->state === 'READ_ONLY' => ['Tu institución quedó en solo lectura', "Todos pueden entrar, mirar y descargar. No se puede agregar, publicar ni rendir. Si no se renueva, se cierra el $closes.", 'read'],
            $gone >= 85 => ['Últimos días para recuperar tu institución', 'Se guarda hasta cumplir 90 días cerrada. Escríbenos si quieres seguir o llevarte tus datos.', 'gone85'],
            $gone >= 60 => ['Tu institución sigue guardada', 'Está cerrada y se guarda hasta cumplir 90 días. Escríbenos si quieres seguir o llevarte tus datos.', 'gone60'],
            default => ['Tu institución se cerró', 'Nadie puede entrar. Guardamos todo durante 90 días: escríbenos si quieres seguir.', 'ended'],
        };
        event(new PlanNews($title, $body, "plan-$key:{$s->ends_on}", 'URGENT'));
    }

    private static function days(string $from, string $to): int
    {
        return (int) Carbon::parse($from)->diffInDays(Carbon::parse($to));
    }

    private static function when(int $left, string $day): string
    {
        return match ($left) {
            0 => 'hoy', 1 => 'mañana', default => "el $day",
        };
    }

    private static function said(string $date): string
    {
        $d = Carbon::parse($date);

        return $d->day.' de '.self::MONTHS[$d->month - 1];
    }
}
