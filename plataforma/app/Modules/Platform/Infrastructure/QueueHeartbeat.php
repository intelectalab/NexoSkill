<?php

declare(strict_types=1);

namespace App\Modules\Platform\Infrastructure;

use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Cache;

/** El programador lo encola cada 10 segundos. Si deja marca, funcionan el programador y las colas. */
final class QueueHeartbeat implements ShouldQueue
{
    use Queueable;

    public const string KEY = 'platform:queue-heartbeat';

    public const int ALIVE_SECONDS = 45;

    public function handle(): void
    {
        Cache::put(self::KEY, true, self::ALIVE_SECONDS);
    }
}
