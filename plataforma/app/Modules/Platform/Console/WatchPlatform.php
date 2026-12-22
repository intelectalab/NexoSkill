<?php

declare(strict_types=1);

namespace App\Modules\Platform\Console;

use App\Modules\Platform\Application\Watch;
use Illuminate\Console\Command;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * En producción corre cada 2 minutos en su propio servicio, sin el programador, la cola ni Redis: así nota si fallan.
 * Avisa de un problema cuando lo ve dos veces seguidas, otra vez cada 6 horas si sigue, y cuando se resuelve.
 */
final class WatchPlatform extends Command
{
    protected $signature = 'plataforma:vigilar';

    protected $description = 'Busca problemas del servidor y avisa por correo';

    private const string KEY = 'platform:watch';

    private const int REPEAT_SECONDS = 6 * 3600;

    public function handle(Watch $watch): int
    {
        $now = now()->getTimestamp();
        $problems = $watch->problems();

        /** @var array{seen: list<string>, told: array<string, int>} $state */
        $state = $this->remember(fn () => Cache::store('file')->get(self::KEY)) ?? ['seen' => [], 'told' => []];
        $lasting = array_intersect_key($problems, array_flip($state['seen']));
        $solved = array_diff_key($state['told'], $problems);
        $new = array_filter($lasting, fn (string $code): bool => $now - ($state['told'][$code] ?? 0) >= self::REPEAT_SECONDS, ARRAY_FILTER_USE_KEY);

        $told = array_diff_key($state['told'], $solved);
        if ($new !== [] || $solved !== []) {
            Log::log($new === [] ? 'info' : 'error', 'Vigilancia', ['problems' => array_values($lasting), 'solved' => array_keys($solved)]);
            if ($this->tell($lasting, $solved === [] ? 0 : count($solved))) {
                $told = [...$told, ...array_fill_keys(array_keys($new), $now)];
            } else {
                // No salió: se intenta de nuevo en la siguiente vuelta
                $told = $state['told'];
            }
        }
        $this->remember(fn () => Cache::store('file')->forever(self::KEY, ['seen' => array_keys($problems), 'told' => $told]));

        foreach ($problems as $problem) {
            $this->warn($problem);
        }
        if ($problems === []) {
            $this->info('Todo en orden.');
        }

        return self::SUCCESS;
    }

    /** @param array<string, string> $problems */
    private function tell(array $problems, int $solved): bool
    {
        $to = config()->string('services.alerts.email');
        if ($to === '') {
            return true;
        }
        $lines = $problems === [] ? ['Se resolvió lo que te habíamos avisado.'] : ['Esto necesita que alguien lo mire:', '', ...array_map(fn (string $p): string => "- $p", array_values($problems))];
        if ($problems !== [] && $solved > 0) {
            $lines[] = '';
            $lines[] = $solved === 1 ? 'Otro problema ya se resolvió.' : "Otros $solved problemas ya se resolvieron.";
        }
        $lines[] = '';
        $lines[] = 'Servidor: '.config()->string('tenancy.domain');

        try {
            Mail::raw(implode("\n", $lines), fn (Message $m) => $m->to($to)->subject($problems === [] ? 'NexoSkill: resuelto' : 'NexoSkill: hay un problema en el servidor'));

            return true;
        } catch (Throwable $e) {
            Log::critical('No salió el aviso de la vigilancia', ['error' => $e->getMessage()]);

            return false;
        }
    }

    /** Sin memoria se vigila igual. */
    private function remember(callable $use): mixed
    {
        try {
            return $use();
        } catch (Throwable) {
            return null;
        }
    }
}
