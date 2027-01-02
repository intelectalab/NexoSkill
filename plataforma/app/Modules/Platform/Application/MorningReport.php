<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use App\Modules\Platform\Infrastructure\ClientPlans;
use App\Modules\Platform\Infrastructure\TeamStore;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Mail;

/** Cada mañana, al equipo: pruebas que terminan, pagos vencidos, clientes sin actividad y los que ya cumplieron su plazo. Si no hay nada, no escribe. */
final class MorningReport implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    private const int QUIET_DAYS = 14;

    public int $timeout = 300;

    public int $tries = 1;

    public int $uniqueFor = 600;

    public function handle(ClientPlans $clients): void
    {
        $today = now('America/Lima')->startOfDay();
        $lines = ['Pruebas que terminan esta semana' => [], 'Pagos vencidos' => [], 'Llegaron a los alumnos de su plan, o lo pasaron: ofréceles el que sigue' => [], 'Sin actividad hace más de '.self::QUIET_DAYS.' días' => [], 'Cerradas hace 90 días: toca decidir si se eliminan' => [], 'De baja: ofréceles volver o llevarse sus datos' => []];
        [$trials, $late, $over, $quiet, $gone, $soon] = array_keys($lines);
        foreach ($clients->clients() as $c) {
            $plan = $c['plan'];
            // Dada de baja a mano: se avisa a los 60, a los 85 y a los 90 días
            $shut = $c['closed_on'] === null ? 0 : (int) Carbon::parse($c['closed_on'], 'America/Lima')->diffInDays($today);
            if ($shut >= 90) {
                $lines[$gone][] = $c['name'];
            } elseif ($shut === 60 || $shut === 85) {
                $lines[$soon][] = "{$c['name']}: quedan ".(90 - $shut).' días';
            }
            if ($plan === null || $c['suspended']) {
                continue;
            }
            $left = $plan['ends_on'] === null ? null : (int) $today->diffInDays(Carbon::parse($plan['ends_on'], 'America/Lima'));
            if ($plan['state'] === 'TRIAL' && $left <= 7) {
                $lines[$trials][] = "{$c['name']}: ".match ($left) {
                    0 => 'hoy', 1 => 'mañana', default => "en $left días"
                };
            } elseif (! $plan['trial'] && in_array($plan['state'], ['LATE', 'READ_ONLY'], true)) {
                $lines[$late][] = "{$c['name']}: S/ ".number_format($plan['price'], 2).', hace '.-$left.($left === -1 ? ' día' : ' días').($plan['state'] === 'READ_ONLY' ? ', en solo lectura' : '');
            } elseif ($plan['state'] === 'ENDED' && $left <= -($plan['trial'] ? 120 : 135)) {
                $lines[$gone][] = $c['name'];
            }
            ['used' => $used, 'limit' => $cap, 'stopped' => $stopped] = $c['students'];
            if ($plan['state'] !== 'ENDED' && $cap !== null && $cap > 0 && ($used > $cap || $stopped)) {
                $lines[$over][] = "{$c['name']}: $used de $cap este mes".($stopped ? ', ya no puede crear cuentas' : '');
            }
            if (in_array($plan['state'], ['TRIAL', 'ACTIVE'], true) && ($c['last_seen_at'] === null || Carbon::parse($c['last_seen_at'])->lt(now()->subDays(self::QUIET_DAYS)))) {
                $lines[$quiet][] = $c['name'].($c['last_seen_at'] === null ? ': nadie entró todavía' : '');
            }
        }
        $lines = array_filter($lines);
        if ($lines === []) {
            return;
        }
        $body = implode("\n\n", array_map(fn (string $title, array $of): string => "$title\n".implode("\n", array_map(fn (string $l): string => "- $l", $of)), array_keys($lines), $lines));
        foreach (TeamStore::who('billing')->pluck('a.email') as $email) {
            Mail::to($email)->queue(new TeamLetter('Tus clientes, hoy', $body, '/uso', 'Ver los clientes'));
        }
    }
}
