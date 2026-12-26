<?php

declare(strict_types=1);

namespace App\Modules\Notices\Application;

use App\Shared\Tenancy\TenantContext;
use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Cada 15 minutos, lo que está por cerrar, lo que se abrió y lo que cerró. Correr dos veces no avisa dos veces. */
final class RemindDeadlines implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $timeout = 600;

    public int $tries = 1;

    public int $uniqueFor = 840;

    public function handle(TenantContext $context, StudentReminders $students, TeacherReminders $teachers): void
    {
        /** @var list<object{id: string}> $tenants */
        $tenants = DB::select('select id from app.active_tenants() as t(id)');
        foreach ($tenants as $tenant) {
            try {
                $context->runForTenant($tenant->id, fn () => $context->elevate(function () use ($students, $teachers): void {
                    $now = now()->toDateTimeImmutable()->setTimezone(new DateTimeZone((string) (DB::table('tenant_settings')->value('timezone') ?? 'America/Lima')));
                    $students->opened($now);
                    $students->closing($now);
                    $teachers->closing($now);
                    $teachers->closed($now);
                    $teachers->week($now);
                }));
            } catch (Throwable $e) {
                // Una institución que falla no detiene a las demás
                report($e);
            }
        }
    }

    /** Lo que hace único al aviso de un cierre: si cambia la fecha, se avisa de nuevo. */
    public static function key(string $what, string $itemId, int $hours, DateTimeImmutable $due): string
    {
        return "$what:$itemId:$hours:".$due->setTimezone(new DateTimeZone('UTC'))->format('YmdHi');
    }

    /** @param list<string> $names */
    public static function join(array $names, int $most = 3): string
    {
        $more = count($names) - $most;
        if ($more > 0) {
            return implode(', ', array_slice($names, 0, $most))." y $more más";
        }
        $last = array_pop($names);

        return $names === [] ? (string) $last : implode(', ', $names)." y $last";
    }
}
