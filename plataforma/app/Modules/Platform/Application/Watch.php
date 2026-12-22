<?php

declare(strict_types=1);

namespace App\Modules\Platform\Application;

use App\Modules\Platform\Infrastructure\Incidents;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Lo que alguien tiene que mirar ahora. Cada problema, en una frase que se entienda sin abrir el servidor. */
final readonly class Watch
{
    private const array SERVICES = ['database' => 'la base de datos', 'redis' => 'Redis', 'queue' => 'las tareas en segundo plano',
        'math' => 'el corrector de matemática', 'antivirus' => 'el antivirus', 'realtime' => 'el tiempo real'];

    public function __construct(private CheckServices $services) {}

    /** @return array<string, string> */
    public function problems(): array
    {
        $found = [];
        foreach (($this->services)() as $service) {
            if (! $service->ok) {
                $found["service:{$service->code}"] = 'Sin respuesta: '.(self::SERVICES[$service->code] ?? $service->code).'.';
            }
        }

        $checks = [
            'errors' => fn (): ?string => ($n = Incidents::recent(Incidents::ERRORS)) >= 5 ? "$n peticiones terminaron en error en los últimos minutos." : null,
            'slow' => fn (): ?string => ($n = Incidents::recent(Incidents::SLOW)) >= 20 ? "$n peticiones tardaron más de 2 segundos en los últimos minutos." : null,
            'jobs' => fn (): ?string => ($n = Incidents::recent(Incidents::JOBS)) > 0 ? "Fallaron $n tareas en segundo plano." : null,
            'mail' => fn (): ?string => ($n = self::lateMail()) > 0 ? "$n correos llevan más de 10 minutos sin salir." : null,
            'disk' => fn (): ?string => ($free = self::freeDisk()) < config()->integer('services.alerts.disk_percent') ? "Queda $free % de disco libre." : null,
            'backup' => self::backup(...),
        ];
        foreach ($checks as $code => $check) {
            try {
                $problem = $check();
            } catch (Throwable $e) {
                // Si no se pudo mirar, casi siempre es porque un servicio de arriba está caído, y ya se dijo
                $problem = $found === [] ? "No se pudo comprobar «{$code}»: ".$e::class.'.' : null;
            }
            if ($problem !== null) {
                $found[$code] = $problem;
            }
        }

        return $found;
    }

    /** De todas las instituciones: por eso usa la conexión del equipo. */
    private static function lateMail(): int
    {
        return DB::connection('pgsql_platform')->table('outbox_events')->whereNull('dispatched_at')
            ->whereRaw("(created_at < now() - interval '10 minutes' and attempts > 0 or available_at < now() - interval '10 minutes')")
            // Lo que se rindió hace días ya se avisó
            ->whereRaw("created_at > now() - interval '3 days'")->count();
    }

    private static function freeDisk(): int
    {
        $path = storage_path('app');

        return (int) round(100 * (float) disk_free_space($path) / max(1.0, (float) disk_total_space($path)));
    }

    private static function backup(): ?string
    {
        $mark = config()->string('services.backup.mark');
        if ($mark === '') {
            return null;
        }
        clearstatcache(true, $mark);
        $hours = is_file($mark) ? intdiv(now()->getTimestamp() - (int) filemtime($mark), 3600) : null;

        return match (true) {
            $hours === null => 'Todavía no hay ningún respaldo comprobado.',
            $hours >= 12 => "El último respaldo comprobado es de hace $hours horas.",
            default => null,
        };
    }
}
